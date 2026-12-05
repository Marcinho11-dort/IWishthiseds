"""Build the Uzspace Hackathon Challenge 1 (Sardoba flood) deliverables.

Run with the isolated analysis environment, for example:

    uv run --with-requirements server/analysis/requirements-flood.txt \
        python server/analysis/build_flood.py

The script reads the official local data pack, performs a transparent Sentinel-1
VV change detection, intersects the new-flood mask with cropland and OSM roads,
writes the required ``outputs/`` files and prepares small web assets for the
existing map page.

Method summary
--------------
* 3x3 median speckle filter on pre/post VV and VH.
* Directional backscatter decrease: ``post_VV - pre_VV <= -2.0 dB``.
* Water-like post-event backscatter: ``post_VV <= -14.0 dB``.
* Permanent water unconditionally excluded (``permanent_water_mask == 1``).
* Flood patches smaller than 10 pixels (0.1 ha) removed.
* All area/length calculations in EPSG:32642 on the supplied 10 m grid.

Thresholds were chosen on the 10 labelled development points only. The 36
validation points are used strictly for self-diagnostic reporting.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import shutil
import sys
from pathlib import Path
from typing import Any

import geopandas as gpd
import numpy as np
import rasterio
from PIL import Image
from rasterio.features import shapes as raster_shapes
from rasterio.transform import rowcol, xy
from rasterio.warp import transform_bounds
from scipy import ndimage
from shapely import STRtree, union_all
from shapely.geometry import Point, shape

EPSG_METRIC = "EPSG:32642"
EPSG_WGS84 = "EPSG:4326"

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PACK = ROOT / "server" / "storage" / "sardoba_pack" / "extracted" / "uzspace_ch1_sardoba_flood_pack"
DEFAULT_OUTPUTS = ROOT / "outputs"
# Static copy of the web assets so the GitHub Pages build works without the FastAPI backend.
DEFAULT_STATIC = ROOT / "app" / "public" / "flood"

# Fixed, documented thresholds. Tuned on dev_examples.gpkg only.
VV_DROP_DB = -2.0
POST_VV_WATER_DB = -14.0
MEDIAN_SIZE = 3
MIN_PATCH_PX = 10  # 10 pixels x 100 m2 = 0.1 ha


def _log(message: str) -> None:
    print(f"[flood] {message}", file=sys.stderr, flush=True)


def _read_raster(path: Path) -> tuple[np.ndarray, rasterio.Affine, Any, float | None]:
    with rasterio.open(path) as src:
        return src.read(1), src.transform, src.crs, src.nodata


def _median(arr: np.ndarray, nodata: float | None, size: int = MEDIAN_SIZE) -> np.ndarray:
    valid = arr != nodata if nodata is not None else np.ones(arr.shape, dtype=bool)
    if not valid.any():
        return arr.copy()
    filled = np.where(valid, arr, float(np.nanmedian(arr[valid])))
    out = ndimage.median_filter(filled, size=size)
    out[~valid] = nodata if nodata is not None else np.nan
    return out


def _remove_small_patches(mask: np.ndarray, min_px: int) -> np.ndarray:
    if not mask.any():
        return mask
    labels, count = ndimage.label(mask, structure=np.ones((3, 3), dtype=bool))
    if count == 0:
        return mask
    sizes = np.bincount(labels.ravel(), minlength=count + 1)
    sizes[0] = 0  # background must never become part of the flood mask
    return np.take(sizes >= min_px, labels)

def _mask_to_gdf(
    mask: np.ndarray,
    transform: rasterio.Affine,
    crs: Any,
    *,
    min_area_m2: float = 0.0,
) -> gpd.GeoDataFrame:
    # ``rasterio.features.shapes`` already returns one polygon per contiguous
    # region, so the regions are disjoint and no expensive union is needed.
    rows: list[dict[str, Any]] = []
    for geom, value in raster_shapes(mask.astype("uint8"), mask=mask, transform=transform):
        if int(value) != 1:
            continue
        poly = shape(geom)
        if poly.is_empty or poly.area < min_area_m2:
            continue
        rows.append({"area_ha": round(poly.area / 10_000.0, 4), "geometry": poly})
    if not rows:
        return gpd.GeoDataFrame({"area_ha": [], "geometry": []}, crs=crs)
    rows.sort(key=lambda r: float(r["area_ha"]), reverse=True)
    return gpd.GeoDataFrame(rows, crs=crs)


def _sample_mask(mask: np.ndarray, transform: rasterio.Affine, lon: float, lat: float) -> bool:
    # Points are stored in EPSG:32642 in the pack; callers pass projected coords.
    row, col = rowcol(transform, lon, lat)
    if row < 0 or col < 0 or row >= mask.shape[0] or col >= mask.shape[1]:
        return False
    return bool(mask[row, col])


def _db_to_rgba(arr: np.ndarray, aoi: np.ndarray, lo: float = -25.0, hi: float = 0.0) -> np.ndarray:
    scaled = np.clip((arr - lo) / (hi - lo) * 255.0, 0, 255).astype(np.uint8)
    rgba = np.zeros((*arr.shape, 4), dtype=np.uint8)
    rgba[..., 0] = scaled
    rgba[..., 1] = scaled
    rgba[..., 2] = scaled
    rgba[..., 3] = np.where(aoi, 255, 0).astype(np.uint8)
    return rgba


def _diff_rgba(diff: np.ndarray, aoi: np.ndarray, lo: float = -10.0, hi: float = 10.0) -> np.ndarray:
    norm = np.clip((diff - lo) / (hi - lo), 0, 1)
    rgba = np.zeros((*diff.shape, 4), dtype=np.uint8)
    # negative (backscatter decrease / water) -> cyan-blue; positive -> orange-red
    rgba[..., 0] = np.where(norm < 0.5, (norm * 2 * 30).astype(np.uint8), (120 + (norm - 0.5) * 2 * 135).astype(np.uint8))
    rgba[..., 1] = np.where(norm < 0.5, (80 + norm * 2 * 160).astype(np.uint8), (180 - (norm - 0.5) * 2 * 120).astype(np.uint8))
    rgba[..., 2] = np.where(norm < 0.5, (150 + norm * 2 * 105).astype(np.uint8), (60 - (norm - 0.5) * 2 * 40).astype(np.uint8))
    rgba[..., 3] = np.where(aoi, 230, 0).astype(np.uint8)
    return rgba


def _overlay_rgba(mask: np.ndarray, aoi: np.ndarray, color: tuple[int, int, int], alpha: int = 190) -> np.ndarray:
    rgba = np.zeros((*mask.shape, 4), dtype=np.uint8)
    rgba[..., 0] = color[0]
    rgba[..., 1] = color[1]
    rgba[..., 2] = color[2]
    rgba[..., 3] = np.where(mask & aoi, alpha, 0).astype(np.uint8)
    return rgba


def _save_png(rgba: np.ndarray, path: Path, max_width: int = 1600) -> None:
    img = Image.fromarray(rgba, mode="RGBA")
    if img.width > max_width:
        height = max(1, round(img.height * max_width / img.width))
        img = img.resize((max_width, height), Image.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)


def _write_csv(path: Path, rows: list[dict[str, Any]], fieldnames: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in fieldnames})


def _write_web_geojson(gdf: gpd.GeoDataFrame, path: Path, simplify_deg: float | None = None) -> None:
    if gdf.empty:
        payload = {"type": "FeatureCollection", "features": []}
    else:
        out = gdf.to_crs(EPSG_WGS84)
        if simplify_deg:
            out = out.copy()
            out["geometry"] = out.geometry.simplify(simplify_deg, preserve_topology=True)
        payload = json.loads(out.to_json(drop_id=True))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _road_class_rank(highway: str) -> int:
    order = {
        "motorway": 0,
        "trunk": 1,
        "primary": 2,
        "secondary": 3,
        "tertiary": 4,
        "unclassified": 5,
        "residential": 6,
        "living_street": 7,
        "service": 8,
        "track": 9,
        "path": 10,
        "footway": 11,
        "construction": 12,
    }
    base = str(highway or "").replace("_link", "")
    return order.get(base, 20)


def _make_priority_locations(
    flood_gdf: gpd.GeoDataFrame,
    flood_mask: np.ndarray,
    transform: rasterio.Affine,
    cropland: np.ndarray,
    worldcover: np.ndarray,
    exposed_roads: gpd.GeoDataFrame,
    aoi_mask: np.ndarray,
) -> gpd.GeoDataFrame:
    candidates: list[dict[str, Any]] = []

    # 1) Exposed road segments, drivable and higher-class roads first.
    if not exposed_roads.empty:
        roads = exposed_roads.copy()
        roads["_rank"] = roads["highway"].map(_road_class_rank)
        roads["_drive"] = roads["is_drivable"].astype(bool)
        roads = roads.sort_values(["_drive", "_rank", "exposed_m"], ascending=[False, True, False])
        for _, row in roads.head(7).iterrows():
            geom = row.geometry
            if geom is None or geom.is_empty:
                continue
            pt = geom.interpolate(0.5, normalized=True)
            candidates.append(
                {
                    "asset_type": "road",
                    "priority_reason": (
                        f"{'Drivable' if row['_drive'] else 'Mapped'} {row['highway']} road segment "
                        f"crossing the flood footprint ({row['exposed_km']:.2f} km exposed)"
                    ),
                    "confidence": "high" if row["_drive"] and row["_rank"] <= 5 else "medium",
                    "notes": "Sentinel-1A post-event 2020-05-05; OSM geometry postdates 2020, so exposure is indicative. Not confirmed road closure.",
                    "_geom": pt,
                    "_score": (100 if row["_drive"] else 20) + (30 - row["_rank"]) + row["exposed_km"],
                }
            )

    # 2) Largest contiguous flooded cropland patches.
    crop_flood = flood_mask & (cropland == 1) & aoi_mask
    if crop_flood.any():
        labels, count = ndimage.label(crop_flood, structure=np.ones((3, 3), dtype=bool))
        if count:
            sizes = ndimage.sum(crop_flood, labels, range(1, count + 1))
            for idx in np.argsort(sizes)[::-1][:7]:
                area_ha = float(sizes[idx]) * 0.01
                if area_ha < 2.0:
                    continue
                cy, cx = ndimage.center_of_mass(crop_flood, labels, idx + 1)
                x, y = xy(transform, int(round(cy)), int(round(cx)))
                candidates.append(
                    {
                        "asset_type": "cropland",
                        "priority_reason": f"Large contiguous flooded cropland block ({area_ha:.1f} ha) inside ESA WorldCover 2020 class 40",
                        "confidence": "high" if area_ha >= 20 else "medium",
                        "notes": "Cropland mask is ESA WorldCover 2020 class 40; exposure is potential, not confirmed crop loss.",
                        "_geom": Point(x, y),
                        "_score": area_ha,
                    }
                )

    # 3) Built-up / settlement edge candidates, if the flood touches them.
    built = (worldcover == 50) & flood_mask & aoi_mask
    if built.any():
        labels, count = ndimage.label(built, structure=np.ones((3, 3), dtype=bool))
        if count:
            sizes = ndimage.sum(built, labels, range(1, count + 1))
            for idx in np.argsort(sizes)[::-1][:3]:
                area_ha = float(sizes[idx]) * 0.01
                if area_ha < 0.5:
                    continue
                cy, cx = ndimage.center_of_mass(built, labels, idx + 1)
                x, y = xy(transform, int(round(cy)), int(round(cx)))
                candidates.append(
                    {
                        "asset_type": "settlement_edge",
                        "priority_reason": f"Flood footprint touches built-up WorldCover 2020 class 50 ({area_ha:.1f} ha in patch)",
                        "confidence": "medium",
                        "notes": "Built-up class is a land-cover proxy; no population or damage data is included.",
                        "_geom": Point(x, y),
                        "_score": 40 + area_ha,
                    }
                )

    # 4) Fallback: largest flood patches, so at least 10 locations are always available.
    if len(candidates) < 10 and flood_gdf is not None and not flood_gdf.empty:
        flood_sorted = flood_gdf.sort_values("area_ha", ascending=False)
        for _, row in flood_sorted.head(20).iterrows():
            if len(candidates) >= 12:
                break
            pt = row.geometry.representative_point()
            candidates.append(
                {
                    "asset_type": "mixed",
                    "priority_reason": f"Flood patch of {row['area_ha']:.1f} ha; inspect margin and nearby assets",
                    "confidence": "uncertain" if row["area_ha"] < 5 else "medium",
                    "notes": "Fallback priority location selected from the flood extent where asset layers are sparse.",
                    "_geom": pt,
                    "_score": float(row["area_ha"]) * 0.5,
                }
            )

    # Rank and de-duplicate nearby points.
    candidates.sort(key=lambda c: c["_score"], reverse=True)
    chosen: list[dict[str, Any]] = []
    for cand in candidates:
        pt = cand["_geom"]
        if any(pt.distance(other["_geom"]) < 400 for other in chosen):
            continue
        chosen.append(cand)
        if len(chosen) >= 12:
            break
    # Relax spacing if we still do not have 10 points.
    if len(chosen) < 10:
        for cand in candidates:
            if cand in chosen:
                continue
            chosen.append(cand)
            if len(chosen) >= 10:
                break

    rows = []
    for rank, cand in enumerate(chosen, start=1):
        pt = cand["_geom"]
        wgs = gpd.GeoSeries([pt], crs=EPSG_METRIC).to_crs(EPSG_WGS84).iloc[0]
        rows.append(
            {
                "location_id": f"FL-{rank:03d}",
                "lat": round(float(wgs.y), 6),
                "lon": round(float(wgs.x), 6),
                "asset_type": cand["asset_type"],
                "priority_rank": rank,
                "priority_reason": cand["priority_reason"],
                "confidence": cand["confidence"],
                "notes": cand["notes"],
                "geometry": pt,
            }
        )
    return gpd.GeoDataFrame(rows, crs=EPSG_METRIC)


def build(pack: Path, outputs: Path, static: Path | None = None) -> dict[str, Any]:
    if not pack.exists():
        raise SystemExit(f"Data pack not found: {pack}")

    pre_vv, transform, crs, nodata = _read_raster(pack / "02_sar" / "s1a_pre_20200423_vv_db.tif")
    _log(f"pre VV loaded {pre_vv.shape} {pre_vv.dtype}")
    post_vv, _, _, _ = _read_raster(pack / "02_sar" / "s1a_post_20200505_vv_db.tif")
    pre_vh, _, _, _ = _read_raster(pack / "02_sar" / "s1a_pre_20200423_vh_db.tif")
    post_vh, _, _, _ = _read_raster(pack / "02_sar" / "s1a_post_20200505_vh_db.tif")
    permanent, _, _, _ = _read_raster(pack / "03_water" / "permanent_water_mask.tif")
    cropland, _, _, _ = _read_raster(pack / "04_exposure" / "cropland_mask_2020.tif")
    worldcover, _, _, _ = _read_raster(pack / "04_exposure" / "worldcover_2020_10m.tif")

    pre_vv_f = _median(pre_vv, nodata)
    post_vv_f = _median(post_vv, nodata)
    pre_vh_f = _median(pre_vh, nodata)
    post_vh_f = _median(post_vh, nodata)
    dvv = np.subtract(post_vv_f, pre_vv_f, dtype=np.float32)
    dvh = np.subtract(post_vh_f, pre_vh_f, dtype=np.float32)

    valid = (pre_vv != nodata) & (post_vv != nodata) & (pre_vh != nodata) & (post_vh != nodata)
    valid &= permanent != 255
    # The raw bands are no longer needed; release them before polygonization.
    del pre_vv, post_vv, pre_vh, post_vh, pre_vh_f, post_vh_f, dvh

    aoi = gpd.read_file(pack / "01_aoi" / "pilot_boundary.gpkg")
    if aoi.crs is None or aoi.crs.to_string() != EPSG_METRIC:
        aoi = aoi.to_crs(EPSG_METRIC)
    aoi_mask = rasterio.features.rasterize(
        [(geom, 1) for geom in aoi.geometry],
        out_shape=dvv.shape,
        transform=transform,
        fill=0,
        dtype="uint8",
    ).astype(bool)
    aoi_mask &= valid

    flood = dvv <= VV_DROP_DB
    flood &= post_vv_f <= POST_VV_WATER_DB
    flood &= valid
    flood &= permanent != 1
    flood &= aoi_mask
    flood = _remove_small_patches(flood, MIN_PATCH_PX)

    flood_area_ha = float(flood.sum()) * 0.01
    crop_exposed = flood & (cropland == 1)
    crop_area_ha = float(crop_exposed.sum()) * 0.01
    _log(f"flood mask: {flood_area_ha:.1f} ha, cropland {crop_area_ha:.1f} ha")

    flood_gdf = _mask_to_gdf(flood, transform, crs, min_area_m2=100.0)
    _log(f"flood polygons: {len(flood_gdf)}")
    if flood_gdf.empty:
        flood_gdf = gpd.GeoDataFrame({"area_ha": [0.0], "geometry": [aoi.geometry.iloc[0].intersection(aoi.geometry.iloc[0])]}, crs=crs)

    # Roads clipped to the flood footprint. The flood polygons are disjoint, so a
    # spatial index avoids building one huge (and very slow) union geometry.
    roads = gpd.read_file(pack / "04_exposure" / "osm_roads.gpkg")
    if roads.crs is None or roads.crs.to_string() != EPSG_METRIC:
        roads = roads.to_crs(EPSG_METRIC)
    flood_geoms = [g for g in flood_gdf.geometry if g is not None and not g.is_empty]
    tree = STRtree(flood_geoms) if flood_geoms else None
    road_rows: list[dict[str, Any]] = []
    if tree is not None:
        attrs = [c for c in roads.columns if c != "geometry"]
        for _, road in roads.iterrows():
            geom = road.geometry
            if geom is None or geom.is_empty:
                continue
            pieces = []
            total_m = 0.0
            for idx in tree.query(geom):
                piece = geom.intersection(flood_geoms[int(idx)])
                if piece.is_empty:
                    continue
                total_m += piece.length
                pieces.append(piece)
            if total_m <= 0:
                continue
            clipped = union_all(pieces) if len(pieces) > 1 else pieces[0]
            record = {a: road[a] for a in attrs}
            record["geometry"] = clipped
            record["exposed_m"] = round(float(total_m), 2)
            road_rows.append(record)
    if road_rows:
        exposed_roads = gpd.GeoDataFrame(road_rows, crs=roads.crs)
        exposed_roads["exposed_km"] = (exposed_roads["exposed_m"] / 1000.0).round(3)
    else:
        exposed_roads = roads.iloc[0:0].copy()
        exposed_roads["exposed_m"] = []
        exposed_roads["exposed_km"] = []
    exposed_drivable_km = float(exposed_roads.loc[exposed_roads["is_drivable"].astype(bool), "exposed_km"].sum())
    exposed_all_km = float(exposed_roads["exposed_km"].sum())
    _log(f"exposed roads: {len(exposed_roads)} segments, drivable {exposed_drivable_km:.3f} km, all {exposed_all_km:.3f} km")

    # Per-class breakdown, keeping drivable and non-drivable separate.
    class_rows = (
        exposed_roads.groupby(["highway", "is_drivable"], dropna=False)["exposed_km"]
        .sum()
        .reset_index()
        .sort_values(["is_drivable", "exposed_km"], ascending=[False, False])
    )
    class_rows["is_drivable"] = class_rows["is_drivable"].astype(bool)
    class_rows["exposed_km"] = class_rows["exposed_km"].round(3)
    _write_csv(
        outputs / "exposed_roads_by_class.csv",
        class_rows.to_dict("records"),
        ["highway", "is_drivable", "exposed_km"],
    )

    # Validation: sample the final, unfiltered flood mask at every point.
    validation = gpd.read_file(pack / "05_validation" / "validation_points.gpkg")
    validation_rows = []
    counts = {
        "correctly_detected_flooding": 0,
        "false_positives": 0,
        "missed_flooding": 0,
        "correctly_non_flooded": 0,
        "uncertain_cases": 0,
    }
    for _, point in validation.iterrows():
        ref = str(point["suggested_label"]).strip().lower()
        inside = _sample_mask(flood, transform, point.geometry.x, point.geometry.y)
        model = "flooded" if inside else "non_flooded"
        if ref == "uncertain":
            category = "uncertain_cases"
        elif ref == "flooded" and inside:
            category = "correctly_detected_flooding"
        elif ref == "flooded" and not inside:
            category = "missed_flooding"
        elif ref == "non_flooded" and inside:
            category = "false_positives"
        else:
            category = "correctly_non_flooded"
        counts[category] += 1
        validation_rows.append(
            {
                "point_id": point["point_id"],
                "suggested_label": ref,
                "model_output": model,
                "category": category,
                "lon": round(float(point.get("lon", 0.0)), 6),
                "lat": round(float(point.get("lat", 0.0)), 6),
                "stratum": point.get("stratum", ""),
                "notes": "Self-diagnostic only; not an area-wide accuracy estimate.",
            }
        )
    if sum(counts.values()) != 36:
        raise SystemExit(f"Validation category counts must sum to 36, got {sum(counts.values())}")
    _write_csv(
        outputs / "validation_results.csv",
        validation_rows,
        ["point_id", "suggested_label", "model_output", "category", "lon", "lat", "stratum", "notes"],
    )

    # Priority locations.
    priority_gdf = _make_priority_locations(
        flood_gdf, flood, transform, cropland, worldcover, exposed_roads, aoi_mask
    )
    _log(f"priority locations: {len(priority_gdf)}")
    priority_export = priority_gdf.drop(columns=["geometry"]).copy()
    _write_csv(
        outputs / "priority_locations.csv",
        priority_export.to_dict("records"),
        ["location_id", "lat", "lon", "asset_type", "priority_rank", "priority_reason", "confidence", "notes"],
    )
    _write_web_geojson(priority_gdf, outputs / "web" / "priority_locations.geojson")

    # Required vector / raster deliverables.
    outputs.mkdir(parents=True, exist_ok=True)
    _log("writing new_flood_extent.gpkg")
    flood_gdf.to_file(outputs / "new_flood_extent.gpkg", layer="new_flood_extent", driver="GPKG")
    _log("writing exposed_roads.gpkg")
    exposed_roads.to_file(outputs / "exposed_roads.gpkg", layer="exposed_roads", driver="GPKG")
    crop_profile = {
        "driver": "GTiff",
        "height": crop_exposed.shape[0],
        "width": crop_exposed.shape[1],
        "count": 1,
        "dtype": "uint8",
        "crs": crs,
        "transform": transform,
        "compress": "deflate",
        "nodata": 255,
    }
    with rasterio.open(outputs / "exposed_cropland.tif", "w", **crop_profile) as dst:
        dst.write(np.where(crop_exposed, 1, 0).astype("uint8"), 1)

    # Summary metrics.
    summary_rows = [
        {
            "metric": "likely_newly_flooded_area",
            "value": round(flood_area_ha, 2),
            "unit": "ha",
            "notes": "Directional VV decrease <= -2.0 dB and post-event VV <= -14.0 dB; permanent_water_mask == 1 excluded; EPSG:32642.",
        },
        {
            "metric": "potentially_exposed_cropland",
            "value": round(crop_area_ha, 2),
            "unit": "ha",
            "notes": "Flood mask intersected with ESA WorldCover 2020 class 40 (cropland_mask_2020.tif == 1).",
        },
        {
            "metric": "potentially_exposed_drivable_roads",
            "value": round(exposed_drivable_km, 3),
            "unit": "km",
            "notes": "is_drivable == True; road geometry clipped to flood extent; indicative because OSM postdates May 2020.",
        },
        {
            "metric": "potentially_exposed_all_roads",
            "value": round(exposed_all_km, 3),
            "unit": "km",
            "notes": "All highway classes; see exposed_roads_by_class.csv for the per-class breakdown.",
        },
        {
            "metric": "diag_correctly_detected_flooding",
            "value": counts["correctly_detected_flooding"],
            "unit": "count",
            "notes": "Reference=flooded / map=flooded, from the 36 diagnostic validation points.",
        },
        {
            "metric": "diag_false_positives",
            "value": counts["false_positives"],
            "unit": "count",
            "notes": "Reference=non_flooded / map=flooded.",
        },
        {
            "metric": "diag_missed_flooding",
            "value": counts["missed_flooding"],
            "unit": "count",
            "notes": "Reference=flooded / map=non_flooded.",
        },
        {
            "metric": "diag_correctly_non_flooded",
            "value": counts["correctly_non_flooded"],
            "unit": "count",
            "notes": "Reference=non_flooded / map=non_flooded.",
        },
        {
            "metric": "diag_uncertain_cases",
            "value": counts["uncertain_cases"],
            "unit": "count",
            "notes": "Reference label uncertain; counted separately and never used for threshold tuning.",
        },
    ]
    _write_csv(outputs / "summary_metrics.csv", summary_rows, ["metric", "value", "unit", "notes"])

    # Web assets for the existing /map page.
    web = outputs / "web"
    web.mkdir(parents=True, exist_ok=True)
    bounds_wgs = transform_bounds(crs, EPSG_WGS84, *rasterio.open(pack / "02_sar" / "s1a_pre_20200423_vv_db.tif").bounds, densify_pts=21)
    left, bottom, right, top = bounds_wgs
    bounds_payload = {
        "bounds": [left, bottom, right, top],
        "image_coordinates": [[left, top], [right, top], [right, bottom], [left, bottom]],
        "crs": EPSG_WGS84,
        "source_crs": EPSG_METRIC,
    }
    (web / "bounds.json").write_text(json.dumps(bounds_payload, indent=2), encoding="utf-8")

    _save_png(_db_to_rgba(pre_vv_f, aoi_mask), web / "pre_vv.png", max_width=1400)
    _save_png(_db_to_rgba(post_vv_f, aoi_mask), web / "post_vv.png", max_width=1400)
    _save_png(_diff_rgba(dvv, aoi_mask), web / "diff_vv.png", max_width=1200)
    _save_png(_overlay_rgba(flood, aoi_mask, (0, 210, 255), 190), web / "flood_mask.png", max_width=1400)
    _save_png(_overlay_rgba(crop_exposed, aoi_mask, (255, 205, 40), 190), web / "exposed_cropland.png", max_width=1400)

    _write_web_geojson(aoi, web / "aoi.geojson", simplify_deg=0.00002)
    web_flood = flood_gdf[flood_gdf["area_ha"] >= 1.0].copy()
    _write_web_geojson(web_flood, web / "flood_extent.geojson", simplify_deg=0.00015)
    _write_web_geojson(exposed_roads, web / "exposed_roads.geojson", simplify_deg=0.00003)
    validation_web = validation.copy()
    validation_web["category"] = [row["category"] for row in validation_rows]
    validation_web["model_output"] = [row["model_output"] for row in validation_rows]
    _write_web_geojson(validation_web, web / "validation_points.geojson", simplify_deg=None)

    metadata = {
        "challenge": "Uzspace Hackathon 2026 - Challenge 1: Flood Impact Analysis",
        "event": "Sardoba Dam Breach, Syrdarya Region, Uzbekistan",
        "breach_date": "2020-05-01",
        "pre_sar_date": "2020-04-23",
        "post_sar_date": "2020-05-05",
        "pre_scene": "S1A_IW_GRDH_1SDV_20200423T012955_20200423T013020_032248_03BAF3_rtc",
        "post_scene": "S1A_IW_GRDH_1SDV_20200505T012956_20200505T013021_032423_03C11E_rtc",
        "crs_analysis": EPSG_METRIC,
        "grid": {"width": int(dvv.shape[1]), "height": int(dvv.shape[0]), "pixel_m": 10.0},
        "method": {
            "speckle_filter": f"{MEDIAN_SIZE}x{MEDIAN_SIZE} median",
            "vv_drop_threshold_db": VV_DROP_DB,
            "post_vv_water_threshold_db": POST_VV_WATER_DB,
            "permanent_water_rule": "permanent_water_mask.tif == 1 excluded",
            "min_flood_patch_px": MIN_PATCH_PX,
            "min_flood_patch_ha": round(MIN_PATCH_PX * 0.01, 3),
            "road_clip": "road geometry clipped to new_flood_extent polygons",
            "tuning": "Thresholds chosen on 10 dev_examples.gpkg points only; 36 validation points used only for self-diagnostic reporting.",
        },
        "metrics": {
            "likely_newly_flooded_area_ha": round(flood_area_ha, 2),
            "potentially_exposed_cropland_ha": round(crop_area_ha, 2),
            "potentially_exposed_drivable_roads_km": round(exposed_drivable_km, 3),
            "potentially_exposed_all_roads_km": round(exposed_all_km, 3),
            "validation_counts": counts,
        },
        "limitations": [
            "Post-event SAR is from 2020-05-05, four days after the 2020-05-01 breach; it is not the instantaneous peak.",
            "Wet irrigated soil can lower VV backscatter and create false positives; the post-event VV <= -14 dB condition reduces but does not eliminate this.",
            "OSM road geometry postdates May 2020; road exposure totals are indicative only.",
            "SAR cannot confirm damage, road closure, or human presence.",
            "Validation uses 36 self-diagnostic points from Sentinel-2 (2020-04-19 vs 2020-05-04), not an independent area-wide accuracy assessment; the optical reference is one day earlier than the SAR post scene.",
        ],
        "attribution": [
            "Contains modified Copernicus Sentinel data [2020], processed via Microsoft Planetary Computer.",
            "ESA WorldCover 2020 (CC BY 4.0).",
            "JRC Global Surface Water (EC JRC / Google, Pekel et al., 2016).",
            "OpenStreetMap contributors, ODbL.",
        ],
    }
    (outputs / "run_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    # Priority locations as a WGS 84 GeoJSON next to the CSV (either format is accepted).
    _write_web_geojson(priority_gdf, outputs / "priority_locations.geojson")

    # Single summary payload shared by the FastAPI endpoint and the static build.
    metric_map: dict[str, Any] = {}
    for row in summary_rows:
        raw = row["value"]
        try:
            num: Any = float(raw)
            if float(num).is_integer():
                num = int(num)
        except (TypeError, ValueError):
            num = raw
        metric_map[row["metric"]] = {"value": num, "unit": row["unit"], "notes": row["notes"]}
    summary_payload = {
        "ok": True,
        "available": True,
        "dataset": {
            "challenge": metadata["challenge"],
            "event": metadata["event"],
            "breach_date": metadata["breach_date"],
            "pre_sar_date": metadata["pre_sar_date"],
            "post_sar_date": metadata["post_sar_date"],
            "crs": metadata["crs_analysis"],
            "grid": metadata["grid"],
        },
        "metrics": metric_map,
        "validation": {"points": validation_rows, "counts": counts, "total": len(validation_rows)},
        "priority_count": len(priority_gdf),
        "priority_locations": priority_export.to_dict("records"),
        "roads_by_class": class_rows.to_dict("records"),
        "method": metadata["method"],
        "limitations": metadata["limitations"],
        "attribution": metadata["attribution"],
        "outputs": [
            "outputs/summary_metrics.csv",
            "outputs/exposed_roads_by_class.csv",
            "outputs/validation_results.csv",
            "outputs/priority_locations.csv",
            "outputs/new_flood_extent.gpkg",
            "outputs/exposed_roads.gpkg",
            "outputs/exposed_cropland.tif",
        ],
    }
    (web / "summary.json").write_text(json.dumps(summary_payload, indent=2), encoding="utf-8")

    # Mirror the web assets into the frontend so the static (GitHub Pages) build also works.
    if static is not None:
        static.mkdir(parents=True, exist_ok=True)
        for item in sorted(web.iterdir()):
            if item.is_file():
                shutil.copyfile(item, static / item.name)
        _log(f"static flood bundle: {static}")

    # A tiny README for the outputs folder.
    (outputs / "README.md").write_text(
        "# Challenge 1 outputs\n\n"
        "Generated by `server/analysis/build_flood.py` from the official Sardoba local data pack.\n"
        "All area and length values are in EPSG:32642. Road exposure is indicative because the OSM\n"
        "network postdates May 2020. The 36 validation points are a self-diagnostic sample, not an\n"
        "area-wide accuracy estimate.\n",
        encoding="utf-8",
    )

    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Sardoba flood exposure deliverables")
    parser.add_argument("--pack", type=Path, default=DEFAULT_PACK)
    parser.add_argument("--outputs", type=Path, default=DEFAULT_OUTPUTS)
    parser.add_argument("--static", type=Path, default=DEFAULT_STATIC, help="Frontend static bundle mirror (empty path disables)")
    args = parser.parse_args()
    static = args.static if str(args.static) else None
    metadata = build(args.pack, args.outputs, static)
    print(json.dumps(metadata["metrics"], indent=2))


if __name__ == "__main__":
    main()
