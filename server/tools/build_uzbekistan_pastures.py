"""Generate the Uzbekistan AgroPulse national pasture, paddock, water-source, and seasonal NDVI dataset.

Outputs:
  - server/data/pastures_uzbekistan.json
  - app/public/data/pastures_uzbekistan.json
  - app/public/data/uzbekistan_boundary.geojson
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SERVER_OUT = ROOT / "server" / "data" / "pastures_uzbekistan.json"
APP_OUT = ROOT / "app" / "public" / "data" / "pastures_uzbekistan.json"
BOUNDARY_SOURCE = ROOT / "server" / "data" / "uzbekistan_boundary.geojson"
APP_BOUNDARY_OUT = ROOT / "app" / "public" / "data" / "uzbekistan_boundary.geojson"

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def load_uzbekistan_border_rings() -> list[list[list[float]]]:
    source = json.loads(BOUNDARY_SOURCE.read_text(encoding="utf-8"))
    feature = next(
        (f for f in source["features"] if f.get("properties", {}).get("shapeISO") == "UZB"),
        None,
    )
    if not feature:
        raise ValueError(f"Uzbekistan boundary is missing from {BOUNDARY_SOURCE}")

    geometry = feature["geometry"]
    if geometry["type"] == "Polygon":
        polygons = [geometry["coordinates"]]
    elif geometry["type"] == "MultiPolygon":
        polygons = geometry["coordinates"]
    else:
        raise ValueError(f"Unsupported boundary geometry: {geometry['type']}")

    rings = [
        [[float(lon), float(lat)] for lon, lat in polygon[0]]
        for polygon in polygons
        if polygon and len(polygon[0]) >= 4
    ]
    if not rings:
        raise ValueError("Uzbekistan boundary has no valid exterior rings")
    return rings


def _ring_area(ring: list[list[float]]) -> float:
    return abs(sum(
        ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
        for i in range(len(ring) - 1)
    )) / 2


def _make_irregular_polygon(
    lon: float, lat: float, rx_deg: float, ry_deg: float, seed: int, n_pts: int = 12
) -> list[list[float]]:
    ring: list[list[float]] = []
    for i in range(n_pts):
        ang = (2.0 * math.pi * i) / n_pts
        wobble = 0.84 + 0.16 * math.sin(seed * 1.7 + i * 2.1) + 0.08 * math.cos(seed * 0.9 - i * 3.0)
        x = round(lon + rx_deg * wobble * math.cos(ang), 5)
        y = round(lat + ry_deg * wobble * math.sin(ang), 5)
        ring.append([x, y])
    ring.append(ring[0])
    return ring


def _approx_area_ha(lon: float, lat: float, rx_deg: float, ry_deg: float) -> float:
    km_x = rx_deg * 111.32 * math.cos(math.radians(lat))
    km_y = ry_deg * 110.57
    area_km2 = math.pi * km_x * km_y * 0.88
    return round(area_km2 * 100.0, 1)


PASTURE_SPECS = [
    {
        "id": "ustyurt_muynak",
        "name": "Ustyurt & Muynak Steppe",
        "province": "Karakalpakstan",
        "biome": "Arid Semi-Desert Steppe",
        "center": [58.48, 43.52],
        "zoom": 10.6,
        "elevation_m": 104,
        "slope_deg": 2.4,
        "soil_type": "Takyr-Grey Brown Desert",
        "dominant_flora": "Artemisia terrae-albae, Haloxylon aphyllum, Carex physodes",
        "primary_livestock": "Karakul Sheep & Camel",
        "paddock_count": 4,
        "rx": 0.085,
        "ry": 0.062,
        "ndvi_curve": [0.11, 0.14, 0.24, 0.34, 0.31, 0.21, 0.16, 0.14, 0.16, 0.19, 0.15, 0.12],
        "peak_biomass_kg_ha": 640,
        "degradation_pressure": 68,
        "waters": [
            {"id": "wm_1", "name": "Qoshbulaq Artesian Bore", "kind": "artesian_well", "status": "perennial", "offset": [-0.032, 0.018]},
            {"id": "wm_2", "name": "Sudochye Feeder Channel", "kind": "river_canal", "status": "seasonal", "offset": [0.044, -0.024]},
        ],
    },
    {
        "id": "central_kyzylkum",
        "name": "Central Kyzylkum Range",
        "province": "Navoi (Tamdy)",
        "biome": "Sand-Steppe Desert Range",
        "center": [64.61, 41.73],
        "zoom": 10.7,
        "elevation_m": 252,
        "slope_deg": 3.1,
        "soil_type": "Sandy Serozem",
        "dominant_flora": "Astragalus villosissimus, Carex pachystylis, Salsola rigida",
        "primary_livestock": "Karakul Sheep & Goat",
        "paddock_count": 4,
        "rx": 0.095,
        "ry": 0.068,
        "ndvi_curve": [0.10, 0.13, 0.23, 0.32, 0.29, 0.19, 0.15, 0.13, 0.14, 0.17, 0.14, 0.11],
        "peak_biomass_kg_ha": 590,
        "degradation_pressure": 72,
        "waters": [
            {"id": "ck_1", "name": "Tamdybulok Well #4", "kind": "artesian_well", "status": "perennial", "offset": [-0.021, -0.012]},
            {"id": "ck_2", "name": "Ayaqquduq Artesian Station", "kind": "artesian_well", "status": "perennial", "offset": [0.052, 0.025]},
        ],
    },
    {
        "id": "nuratau_piedmont",
        "name": "Nuratau Piedmont Steppe",
        "province": "Navoi (Nurata / Farish)",
        "biome": "Foothill Sagebrush Steppe",
        "center": [66.68, 40.54],
        "zoom": 11.2,
        "elevation_m": 695,
        "slope_deg": 8.6,
        "soil_type": "Light Serozem Loam",
        "dominant_flora": "Poa bulbosa, Artemisia sogdiana, Cousinia microcarpa",
        "primary_livestock": "Sheep, Goat & Horse",
        "paddock_count": 4,
        "rx": 0.070,
        "ry": 0.052,
        "ndvi_curve": [0.16, 0.22, 0.38, 0.56, 0.59, 0.42, 0.28, 0.23, 0.24, 0.29, 0.23, 0.18],
        "peak_biomass_kg_ha": 1240,
        "degradation_pressure": 49,
        "waters": [
            {"id": "np_1", "name": "Hayotsoy Mountain Spring", "kind": "mountain_spring", "status": "perennial", "offset": [-0.018, 0.026]},
            {"id": "np_2", "name": "Uhum Valley Cistern", "kind": "artesian_well", "status": "perennial", "offset": [0.036, -0.015]},
        ],
    },
    {
        "id": "aidar_arnasay",
        "name": "Aidar–Arnasay Shore Range",
        "province": "Jizzakh (Arnasay)",
        "biome": "Lacustrine Riparian Steppe",
        "center": [67.18, 40.88],
        "zoom": 11.1,
        "elevation_m": 258,
        "slope_deg": 1.9,
        "soil_type": "Meadow-Saline Alluvial",
        "dominant_flora": "Phragmites australis, Aeluropus littoralis, Tamarix hispida",
        "primary_livestock": "Dairy Cattle & Sheep",
        "paddock_count": 3,
        "rx": 0.072,
        "ry": 0.050,
        "ndvi_curve": [0.18, 0.23, 0.35, 0.48, 0.53, 0.45, 0.38, 0.34, 0.31, 0.28, 0.23, 0.19],
        "peak_biomass_kg_ha": 1180,
        "degradation_pressure": 44,
        "waters": [
            {"id": "aa_1", "name": "Aidar Bay Shoreline Canal", "kind": "river_canal", "status": "perennial", "offset": [-0.035, 0.012]},
            {"id": "aa_2", "name": "Tuzkon Watering Point", "kind": "artesian_well", "status": "seasonal", "offset": [0.028, -0.018]},
        ],
    },
    {
        "id": "zaamin_alpine",
        "name": "Zaamin Sub-Alpine Yaylov",
        "province": "Jizzakh (Zaamin)",
        "biome": "Montane Lush Meadow",
        "center": [68.41, 39.74],
        "zoom": 11.6,
        "elevation_m": 1940,
        "slope_deg": 14.8,
        "soil_type": "Mountain Brown Forest-Steppe",
        "dominant_flora": "Festuca sulcata, Trifolium repens, Prangos pabularia",
        "primary_livestock": "Horse, Cattle & Sheep",
        "paddock_count": 4,
        "rx": 0.058,
        "ry": 0.044,
        "ndvi_curve": [0.15, 0.19, 0.31, 0.52, 0.72, 0.78, 0.69, 0.58, 0.47, 0.36, 0.24, 0.17],
        "peak_biomass_kg_ha": 2180,
        "degradation_pressure": 28,
        "waters": [
            {"id": "za_1", "name": "Urikli Mountain Stream", "kind": "mountain_spring", "status": "perennial", "offset": [-0.014, 0.016]},
            {"id": "za_2", "name": "Suffa Ridge Snowmelt Spring", "kind": "mountain_spring", "status": "perennial", "offset": [0.026, -0.012]},
        ],
    },
    {
        "id": "kushrabat_steppe",
        "name": "Kushrabat Rolling Steppe",
        "province": "Samarkand (Kushrabat)",
        "biome": "Adyr Rainfed Foothill Pasture",
        "center": [66.66, 40.25],
        "zoom": 11.4,
        "elevation_m": 785,
        "slope_deg": 6.4,
        "soil_type": "Typical Serozem",
        "dominant_flora": "Elytrigia trichophora, Poa bulbosa, Medicago lupulina",
        "primary_livestock": "Sheep, Goat & Beef Cattle",
        "paddock_count": 3,
        "rx": 0.064,
        "ry": 0.048,
        "ndvi_curve": [0.18, 0.25, 0.42, 0.61, 0.58, 0.39, 0.26, 0.21, 0.22, 0.27, 0.22, 0.19],
        "peak_biomass_kg_ha": 1390,
        "degradation_pressure": 46,
        "waters": [
            {"id": "ku_1", "name": "Oqtepa Borehole Station", "kind": "artesian_well", "status": "perennial", "offset": [-0.024, -0.014]},
            {"id": "ku_2", "name": "Jushsoy Creek Trough", "kind": "mountain_spring", "status": "seasonal", "offset": [0.029, 0.019]},
        ],
    },
    {
        "id": "guzor_steppe",
        "name": "Guzor Dry Karakul Belt",
        "province": "Kashkadarya (Guzor)",
        "biome": "Southern Ephemeral Steppe",
        "center": [66.24, 38.62],
        "zoom": 11.3,
        "elevation_m": 528,
        "slope_deg": 4.2,
        "soil_type": "Light Chestnut Loam",
        "dominant_flora": "Carex pachystylis, Hordeum bulbosum, Alhagi pseudalhagi",
        "primary_livestock": "Karakul Sheep & Goat",
        "paddock_count": 3,
        "rx": 0.068,
        "ry": 0.050,
        "ndvi_curve": [0.17, 0.27, 0.46, 0.54, 0.41, 0.24, 0.17, 0.15, 0.16, 0.20, 0.19, 0.17],
        "peak_biomass_kg_ha": 980,
        "degradation_pressure": 61,
        "waters": [
            {"id": "gu_1", "name": "Guzordaryo Diversion Weir", "kind": "river_canal", "status": "seasonal", "offset": [-0.030, 0.010]},
            {"id": "gu_2", "name": "Qorako'l Artesian Pump", "kind": "artesian_well", "status": "perennial", "offset": [0.025, -0.020]},
        ],
    },
    {
        "id": "dehqonobod_uplands",
        "name": "Dehqonobod Juniper Uplands",
        "province": "Kashkadarya (Dehqonobod)",
        "biome": "Juniper-Steppe Highland",
        "center": [66.52, 38.34],
        "zoom": 11.5,
        "elevation_m": 1245,
        "slope_deg": 12.1,
        "soil_type": "Cinnamon Mountain Soil",
        "dominant_flora": "Bromus inermis, Onobrychis grandis, Ferula foetidissima",
        "primary_livestock": "Mountain Goat & Sheep",
        "paddock_count": 4,
        "rx": 0.060,
        "ry": 0.045,
        "ndvi_curve": [0.16, 0.22, 0.37, 0.58, 0.68, 0.61, 0.47, 0.36, 0.31, 0.28, 0.22, 0.17],
        "peak_biomass_kg_ha": 1620,
        "degradation_pressure": 39,
        "waters": [
            {"id": "de_1", "name": "Oqrabot Spring Intake", "kind": "mountain_spring", "status": "perennial", "offset": [-0.020, 0.015]},
            {"id": "de_2", "name": "Beshbuloq Cistern", "kind": "mountain_spring", "status": "perennial", "offset": [0.022, -0.016]},
        ],
    },
    {
        "id": "boysun_mountains",
        "name": "Boysun Mountain Meadow",
        "province": "Surkhandarya (Boysun)",
        "biome": "Highland Tallgrass Meadow",
        "center": [67.21, 38.22],
        "zoom": 11.6,
        "elevation_m": 1680,
        "slope_deg": 15.6,
        "soil_type": "Dark Mountain Cinnamon",
        "dominant_flora": "Dactylis glomerata, Festuca pratensis, Stipa capillata",
        "primary_livestock": "Horse, Cattle & Sheep",
        "paddock_count": 4,
        "rx": 0.056,
        "ry": 0.043,
        "ndvi_curve": [0.16, 0.21, 0.36, 0.59, 0.74, 0.76, 0.64, 0.52, 0.43, 0.34, 0.24, 0.18],
        "peak_biomass_kg_ha": 2050,
        "degradation_pressure": 31,
        "waters": [
            {"id": "bo_1", "name": "Machay Gorge Spring", "kind": "mountain_spring", "status": "perennial", "offset": [-0.016, 0.018]},
            {"id": "bo_2", "name": "Kengdala Stream", "kind": "river_canal", "status": "perennial", "offset": [0.024, -0.014]},
        ],
    },
    {
        "id": "ohangaron_foothills",
        "name": "Ohangaron Chatkal Slope",
        "province": "Tashkent (Ohangaron)",
        "biome": "Sub-Montane Tallgrass",
        "center": [70.11, 41.04],
        "zoom": 11.5,
        "elevation_m": 1340,
        "slope_deg": 11.9,
        "soil_type": "Dark Serozem Foothill",
        "dominant_flora": "Poa pratensis, Agropyron cristatum, Lotus corniculatus",
        "primary_livestock": "Cattle & Horse",
        "paddock_count": 3,
        "rx": 0.058,
        "ry": 0.046,
        "ndvi_curve": [0.17, 0.22, 0.38, 0.60, 0.71, 0.68, 0.54, 0.44, 0.37, 0.31, 0.24, 0.18],
        "peak_biomass_kg_ha": 1840,
        "degradation_pressure": 35,
        "waters": [
            {"id": "oh_1", "name": "Lashkarak Creek Intake", "kind": "river_canal", "status": "perennial", "offset": [-0.022, 0.012]},
            {"id": "oh_2", "name": "Ertoshsoy Spring", "kind": "mountain_spring", "status": "perennial", "offset": [0.020, -0.019]},
        ],
    },
    {
        "id": "kamchik_highland",
        "name": "Kamchik–Pap Ridge Yaylov",
        "province": "Namangan (Pap)",
        "biome": "Alpine Ridge Pasture",
        "center": [70.54, 41.09],
        "zoom": 11.7,
        "elevation_m": 2160,
        "slope_deg": 17.2,
        "soil_type": "Mountain Meadow Sod",
        "dominant_flora": "Kobresia capilliformis, Festuca alaica, Trifolium pratense",
        "primary_livestock": "Horse, Yak & Alpine Sheep",
        "paddock_count": 3,
        "rx": 0.052,
        "ry": 0.041,
        "ndvi_curve": [0.12, 0.15, 0.24, 0.44, 0.67, 0.81, 0.77, 0.66, 0.51, 0.33, 0.20, 0.13],
        "peak_biomass_kg_ha": 2340,
        "degradation_pressure": 24,
        "waters": [
            {"id": "ka_1", "name": "Chodaksoy Glacial Spring", "kind": "mountain_spring", "status": "perennial", "offset": [-0.015, 0.015]},
            {"id": "ka_2", "name": "Rezaksoy Reservoir Edge", "kind": "river_canal", "status": "perennial", "offset": [0.021, -0.013]},
        ],
    },
    {
        "id": "sokh_piedmont",
        "name": "Sokh Valley Terraces",
        "province": "Fergana (Sokh / Rishtan)",
        "biome": "Alluvial Piedmont Terrace",
        "center": [71.13, 39.97],
        "zoom": 11.6,
        "elevation_m": 1160,
        "slope_deg": 9.4,
        "soil_type": "Meadow-Sierozem Terrace",
        "dominant_flora": "Cynodon dactylon, Lolium perenne, Medicago sativa",
        "primary_livestock": "Cattle & Mixed Flock",
        "paddock_count": 3,
        "rx": 0.055,
        "ry": 0.042,
        "ndvi_curve": [0.19, 0.25, 0.41, 0.58, 0.66, 0.60, 0.52, 0.46, 0.41, 0.34, 0.25, 0.20],
        "peak_biomass_kg_ha": 1680,
        "degradation_pressure": 41,
        "waters": [
            {"id": "so_1", "name": "Sokh River Diversion Canal", "kind": "river_canal", "status": "perennial", "offset": [-0.019, -0.012]},
            {"id": "so_2", "name": "Chashma Spring Station", "kind": "mountain_spring", "status": "perennial", "offset": [0.022, 0.014]},
        ],
    },
]

PADDOCK_OFFSETS_3 = [(-0.42, 0.22), (0.36, 0.26), (0.04, -0.34)]
PADDOCK_OFFSETS_4 = [(-0.44, 0.26), (0.38, 0.28), (0.40, -0.28), (-0.36, -0.30)]
PADDOCK_BIOMASS_FACTORS = [1.08, 0.94, 1.02, 0.85]
PADDOCK_NDVI_OFFSETS = [0.04, -0.03, 0.02, -0.05]
PADDOCK_LABELS = ["A", "B", "C", "D"]


def build_dataset() -> dict:
    border_rings = load_uzbekistan_border_rings()
    main_border_ring = max(border_rings, key=_ring_area)
    pastures = []
    water_features = []

    for idx, spec in enumerate(PASTURE_SPECS):
        clon, clat = spec["center"]
        rx, ry = spec["rx"], spec["ry"]
        outer_ring = _make_irregular_polygon(clon, clat, rx, ry, seed=idx + 1, n_pts=16)

        offsets = PADDOCK_OFFSETS_4 if spec["paddock_count"] == 4 else PADDOCK_OFFSETS_3
        paddocks = []
        sub_rx = rx * 0.44
        sub_ry = ry * 0.44

        for pi, (ox, oy) in enumerate(offsets):
            code = PADDOCK_LABELS[pi]
            plon = round(clon + ox * rx, 5)
            plat = round(clat + oy * ry, 5)
            pring = _make_irregular_polygon(plon, plat, sub_rx, sub_ry, seed=(idx + 1) * 10 + pi, n_pts=10)
            ndvi_m = [
                round(max(0.06, min(0.92, v + PADDOCK_NDVI_OFFSETS[pi] * (0.7 + 0.3 * math.sin(mi + pi)))), 3)
                for mi, v in enumerate(spec["ndvi_curve"])
            ]
            area_ha = _approx_area_ha(plon, plat, sub_rx, sub_ry)
            peak_bio = round(spec["peak_biomass_kg_ha"] * PADDOCK_BIOMASS_FACTORS[pi], 1)
            month_bio = [
                round(peak_bio * (nv / max(ndvi_m)) * (0.92 + 0.08 * (nv / 0.8)), 1)
                for nv in ndvi_m
            ]
            # Recommend rotation starting at highest-forage paddock
            paddocks.append({
                "id": f"{spec['id']}_{code}",
                "code": code,
                "name": f"Paddock {code}",
                "center": [plon, plat],
                "area_ha": area_ha,
                "ndvi_by_month": ndvi_m,
                "biomass_kg_ha_by_month": month_bio,
                "rest_recommended_days": 38 + pi * 6,
                "condition_tag": "Prime Forage" if pi == 0 else ("Resting" if pi == 3 else "Rotational"),
                "geometry": {"type": "Polygon", "coordinates": [pring]},
            })

        total_area_ha = round(sum(p["area_ha"] for p in paddocks), 1)
        water_pts = []
        for w in spec["waters"]:
            wlon = round(clon + w["offset"][0], 5)
            wlat = round(clat + w["offset"][1], 5)
            wp = {
                "id": w["id"],
                "pasture_id": spec["id"],
                "name": w["name"],
                "kind": w["kind"],
                "status": w["status"],
                "coordinates": [wlon, wlat],
            }
            water_pts.append(wp)
            water_features.append({
                "type": "Feature",
                "id": w["id"],
                "geometry": {"type": "Point", "coordinates": [wlon, wlat]},
                "properties": {k: v for k, v in wp.items() if k != "coordinates"},
            })

        rotation_order = [p["code"] for p in sorted(paddocks, key=lambda p: max(p["biomass_kg_ha_by_month"]), reverse=True)]
        rotation_route = [
            next(p["center"] for p in paddocks if p["code"] == code)
            for code in rotation_order
        ]

        pastures.append({
            "id": spec["id"],
            "name": spec["name"],
            "province": spec["province"],
            "biome": spec["biome"],
            "center": spec["center"],
            "zoom": spec["zoom"],
            "elevation_m": spec["elevation_m"],
            "slope_deg": spec["slope_deg"],
            "soil_type": spec["soil_type"],
            "dominant_flora": spec["dominant_flora"],
            "primary_livestock": spec["primary_livestock"],
            "area_ha": total_area_ha,
            "ndvi_by_month": spec["ndvi_curve"],
            "peak_biomass_kg_ha": spec["peak_biomass_kg_ha"],
            "degradation_pressure": spec["degradation_pressure"],
            "rotation_order": rotation_order,
            "rotation_route": rotation_route,
            "waters": water_pts,
            "paddocks": paddocks,
            "geometry": {"type": "Polygon", "coordinates": [outer_ring]},
        })

    dataset = {
        "schema": "agropulse-uzbekistan@1.0",
        "version": "uz-pasture-v2.1",
        "title": "AgroPulse Uzbekistan — National Pasture & Rotational Grazing Atlas",
        "status": "demo",
        "disclosure": (
            "3D mountain/steppe elevation (AWS Open Data Terrarium DEM) and 14-day soil moisture, ET0, precipitation & temperature "
            "(Open-Meteo) are LIVE measurements. Monthly pasture NDVI curves and dry-matter biomass yields are structured "
            "ecological baseline fixtures ready for 1-click hackathon organizer GeoJSON/CSV replacement."
        ),
        "country": {
            "name": "Uzbekistan",
            "center": [64.58, 41.38],
            "bbox": [55.99, 37.17, 73.15, 45.59],
            "zoom": 5.35,
            "border_ring": main_border_ring,
            "border_rings": border_rings,
        },
        "months": MONTHS,
        "default_month_index": 4,  # May (peak steppe & alpine transition)
        "livestock_profiles": {
            "sheep_goat": {
                "id": "sheep_goat",
                "label": "Sheep & Goats",
                "daily_dm_kg_per_head": 1.8,
                "ae_equivalent": 0.15,
                "water_l_per_day": 5.5,
                "notes": "Standard Karakul/Fat-tailed ewe intake (~1.8 kg dry matter/day; 0.15 Animal Units).",
            },
            "cattle": {
                "id": "cattle",
                "label": "Beef & Dairy Cattle",
                "daily_dm_kg_per_head": 11.5,
                "ae_equivalent": 1.0,
                "water_l_per_day": 45.0,
                "notes": "1.0 Animal Unit equivalent (~450 kg live weight, 11.5 kg DM/day).",
            },
            "horse": {
                "id": "horse",
                "label": "Steppe Horses",
                "daily_dm_kg_per_head": 13.0,
                "ae_equivalent": 1.15,
                "water_l_per_day": 40.0,
                "notes": "Free-range steppe horse intake (~13.0 kg dry matter/day; 1.15 AU).",
            },
        },
        "method": {
            "proper_use_factor": 0.45,
            "safety_margin_days": 5,
            "carrying_capacity_formula": (
                "Available Forage (kg DM) = Sum(Paddock Area ha * Biomass kg/ha * 0.45 Proper-Use Factor). "
                "Grazing Days = Available Forage / (Head Count * Daily DM Intake kg). "
                "Proper-use cap (45%) preserves 55% residual root-crown cover to prevent desertification."
            ),
            "version": "ap-uz-2026.1",
        },
        "sources": [
            {
                "id": "uzbekistan_administrative_boundary",
                "title": "Uzbekistan administrative boundary (ADM0)",
                "publisher": "geoBoundaries / OpenStreetMap contributors",
                "kind": "administrative_boundary",
                "url": "https://www.geoboundaries.org/",
                "notes": (
                    "Simplified 2017 national boundary; sourced from OpenStreetMap and distributed under "
                    "Open Data Commons Open Database License 1.0."
                ),
            },
            {
                "id": "aws_terrarium_dem",
                "title": "AWS Open Data Mapzen Terrarium 3D DEM",
                "publisher": "Amazon Web Services / Open Data",
                "kind": "live_terrain",
                "url": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
                "notes": "Global 30m-class raster-dem height tiles rendered live in 3D MapLibre terrain.",
            },
            {
                "id": "open_meteo_soil",
                "title": "Open-Meteo Soil Moisture & FAO ET0 API",
                "publisher": "Open-Meteo",
                "kind": "live_api",
                "url": "https://api.open-meteo.com/v1/forecast",
                "notes": "Live key-free API supplying soil_moisture_0_to_7cm, soil_moisture_7_to_28cm, ET0, precipitation & temperature.",
            },
            {
                "id": "uz_ecological_baseline",
                "title": "Uzbekistan Biome NDVI & Biomass Reference Fixtures",
                "publisher": "AgroPulse Synthesis (Demo Baseline)",
                "kind": "demo_fixture",
                "url": None,
                "notes": "Ecologically calibrated seasonal NDVI and forage curves replaceable anytime via the Hackathon Importer.",
            },
        ],
        "pastures": pastures,
        "water_sources_geojson": {"type": "FeatureCollection", "features": water_features},
    }
    return dataset


def main() -> None:
    ds = build_dataset()
    SERVER_OUT.parent.mkdir(parents=True, exist_ok=True)
    APP_OUT.parent.mkdir(parents=True, exist_ok=True)
    APP_BOUNDARY_OUT.write_bytes(BOUNDARY_SOURCE.read_bytes())
    text = json.dumps(ds, ensure_ascii=False, indent=2)
    SERVER_OUT.write_text(text, encoding="utf-8")
    APP_OUT.write_text(text, encoding="utf-8")
    n_paddocks = sum(len(p["paddocks"]) for p in ds["pastures"])
    n_waters = len(ds["water_sources_geojson"]["features"])
    print(f"Generated {len(ds['pastures'])} pasture zones, {n_paddocks} paddocks, {n_waters} water sources.")


if __name__ == "__main__":
    main()
