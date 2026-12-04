"""Expand pastures_uzbekistan.json from 12 to 24 authentic Uzbekistan rangeland zones across all regions."""
from __future__ import annotations

import json
import math
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "pastures_uzbekistan.json"

EXISTING_PANORAMA_MAP = {
    "ustyurt_muynak": ("/panoramas/ustyurt_plateau_360.jpg", 0),
    "central_kyzylkum": ("/panoramas/kyzylkum_desert_360.jpg", 12),
    "nuratau_piedmont": ("/panoramas/nuratau_steppe_360.jpg", 0),
    "aidar_arnasay": ("/panoramas/aidar_shore_360.jpg", 0),
    "zaamin_alpine": ("/panoramas/zaamin_alpine_360.jpg", 0),
    "kushrabat_steppe": ("/panoramas/nuratau_steppe_360.jpg", 110),
    "guzor_steppe": ("/panoramas/kyzylkum_desert_360.jpg", 145),
    "dehqonobod_uplands": ("/panoramas/boysun_ridge_360.jpg", 85),
    "boysun_mountains": ("/panoramas/boysun_ridge_360.jpg", 0),
    "ohangaron_foothills": ("/panoramas/zaamin_alpine_360.jpg", 95),
    "kamchik_highland": ("/panoramas/zaamin_alpine_360.jpg", 185),
    "sokh_piedmont": ("/panoramas/khorezm_oasis_360.jpg", 70),
}

NEW_ZONES = [
    {
        "id": "aralkum_saxaul",
        "name": "Aralkum Saxaul Restoration Belt",
        "province": "Karakalpakstan (Muynak East)",
        "biome": "Salt-Desert Afforestation Steppe",
        "center": [59.82, 43.95],
        "zoom": 10.6,
        "elevation_m": 62,
        "slope_deg": 1.1,
        "soil_type": "Solonchak-Sandy Seabed Loam",
        "dominant_flora": "Haloxylon aphyllum, Tamarix hispida, Climacoptera aralensis",
        "primary_livestock": "Bactrian Camel & Karakul Sheep",
        "area_ha": 11420.0,
        "ndvi_by_month": [0.09, 0.11, 0.19, 0.27, 0.25, 0.18, 0.14, 0.12, 0.14, 0.16, 0.12, 0.10],
        "peak_biomass_kg_ha": 480,
        "degradation_pressure": 82,
        "panorama": "/panoramas/aralkum_chink_360.jpg",
        "panorama_yaw": 20,
        "waters": [
            ("aral_1", "Shegekul Collector Canal", "river_canal", "seasonal", [-0.035, 0.02]),
            ("aral_2", "Qazanketken Artesian Bore", "artesian_well", "perennial", [0.042, -0.018]),
        ],
    },
    {
        "id": "khorezm_tugai",
        "name": "Khorezm Amudarya Tugai Meadow",
        "province": "Khorezm (Hazorasp / Tuproqqala)",
        "biome": "Alluvial Floodplain Oasis Steppe",
        "center": [61.22, 41.32],
        "zoom": 10.9,
        "elevation_m": 118,
        "slope_deg": 1.4,
        "soil_type": "Alluvial Meadow-Tugai Loam",
        "dominant_flora": "Populus euphratica, Alhagi pseudalhagi, Phragmites australis",
        "primary_livestock": "Dairy Cattle & Karakul Sheep",
        "area_ha": 6840.0,
        "ndvi_by_month": [0.16, 0.20, 0.34, 0.48, 0.56, 0.53, 0.47, 0.43, 0.39, 0.31, 0.23, 0.18],
        "peak_biomass_kg_ha": 1360,
        "degradation_pressure": 38,
        "panorama": "/panoramas/khorezm_oasis_360.jpg",
        "panorama_yaw": 0,
        "waters": [
            ("khr_1", "Amudarya Left-Bank Oxbow", "river_canal", "perennial", [-0.025, 0.014]),
            ("khr_2", "Tuyamuyun Feeder Channel", "river_canal", "perennial", [0.031, -0.015]),
        ],
    },
    {
        "id": "bukhara_karakul",
        "name": "Bukhara Karakul Steppe Reserve",
        "province": "Bukhara (Qorako'l / Olot)",
        "biome": "Warm Semi-Desert Karakul Range",
        "center": [63.84, 39.56],
        "zoom": 10.7,
        "elevation_m": 196,
        "slope_deg": 2.1,
        "soil_type": "Irrigated Grey-Brown Sandy Sierozem",
        "dominant_flora": "Carex pachystylis, Artemisia diffusa, Salsola orientalis",
        "primary_livestock": "Bukhara Karakul Sheep",
        "area_ha": 9320.0,
        "ndvi_by_month": [0.13, 0.18, 0.31, 0.42, 0.37, 0.24, 0.19, 0.17, 0.19, 0.22, 0.18, 0.14],
        "peak_biomass_kg_ha": 790,
        "degradation_pressure": 61,
        "panorama": "/panoramas/kyzylkum_desert_360.jpg",
        "panorama_yaw": 75,
        "waters": [
            ("bkh_1", "Amu-Bukhara Tail Canal", "river_canal", "perennial", [-0.032, 0.016]),
            ("bkh_2", "Dengizkul Deep Borehole", "artesian_well", "perennial", [0.036, -0.021]),
        ],
    },
    {
        "id": "konimex_desert",
        "name": "Konimex Kyzylkum Fringe Range",
        "province": "Navoi (Konimex)",
        "biome": "Ephemeral Sand-Gravel Desert",
        "center": [65.18, 40.68],
        "zoom": 10.7,
        "elevation_m": 312,
        "slope_deg": 3.0,
        "soil_type": "Gypsiferous Grey-Brown Desert",
        "dominant_flora": "Kochia prostrata (Izen), Haloxylon persicum, Astragalus",
        "primary_livestock": "Karakul Sheep & Camel",
        "area_ha": 10540.0,
        "ndvi_by_month": [0.12, 0.16, 0.28, 0.38, 0.34, 0.22, 0.17, 0.15, 0.17, 0.20, 0.16, 0.13],
        "peak_biomass_kg_ha": 710,
        "degradation_pressure": 64,
        "panorama": "/panoramas/kyzylkum_desert_360.jpg",
        "panorama_yaw": 210,
        "waters": [
            ("knm_1", "Karakata Artesian Well #4", "artesian_well", "perennial", [-0.028, 0.019]),
            ("knm_2", "Shurkul Seasonal Catchment", "mountain_spring", "seasonal", [0.038, -0.014]),
        ],
    },
    {
        "id": "zarafshan_foothills",
        "name": "Samarkand Zarafshan Adyr Belt",
        "province": "Samarkand (Urgut / Nurobod)",
        "biome": "Rainfed Foothill Ephemeral Meadow",
        "center": [67.18, 39.42],
        "zoom": 11.0,
        "elevation_m": 1120,
        "slope_deg": 9.4,
        "soil_type": "Typical Loess Mountain Sierozem",
        "dominant_flora": "Poa bulbosa, Hordeum bulbosum, Ferula kuhistanica",
        "primary_livestock": "Hissar Sheep & Mountain Goats",
        "area_ha": 5890.0,
        "ndvi_by_month": [0.21, 0.26, 0.42, 0.59, 0.63, 0.48, 0.35, 0.29, 0.31, 0.34, 0.27, 0.22],
        "peak_biomass_kg_ha": 1680,
        "degradation_pressure": 34,
        "panorama": "/panoramas/nuratau_steppe_360.jpg",
        "panorama_yaw": 40,
        "waters": [
            ("zrf_1", "Amanqoton Karst Spring", "mountain_spring", "perennial", [-0.022, 0.015]),
            ("zrf_2", "Dargom Upper Feeder", "river_canal", "perennial", [0.026, -0.017]),
        ],
    },
    {
        "id": "bakhmal_uplands",
        "name": "Bakhmal Turkestan Highland Yaylov",
        "province": "Jizzakh (Bakhmal)",
        "biome": "Sub-Alpine Grass-Forb Yaylov",
        "center": [67.82, 39.72],
        "zoom": 11.1,
        "elevation_m": 1760,
        "slope_deg": 13.8,
        "soil_type": "Dark Mountain Cinnamon Soil",
        "dominant_flora": "Festuca valesiaca, Dactylis glomerata, Juniperus seravschanica",
        "primary_livestock": "Hissar Sheep & Beef Cattle",
        "area_ha": 5120.0,
        "ndvi_by_month": [0.19, 0.22, 0.35, 0.54, 0.69, 0.66, 0.55, 0.46, 0.39, 0.33, 0.25, 0.20],
        "peak_biomass_kg_ha": 2040,
        "degradation_pressure": 24,
        "panorama": "/panoramas/zaamin_alpine_360.jpg",
        "panorama_yaw": 250,
        "waters": [
            ("bkm_1", "Sangzor Headwater Spring", "mountain_spring", "perennial", [-0.019, 0.014]),
            ("bkm_2", "Usmat Alpine Creek", "mountain_spring", "perennial", [0.024, -0.016]),
        ],
    },
    {
        "id": "mirzachul_steppe",
        "name": "Mirzachul & Sardoba Riparian Range",
        "province": "Syrdarya (Sardoba / Boyovut)",
        "biome": "Irrigated Loess-Steppe Transitional Range",
        "center": [68.48, 40.48],
        "zoom": 10.9,
        "elevation_m": 284,
        "slope_deg": 1.8,
        "soil_type": "Light Meadow-Sierozem",
        "dominant_flora": "Medicago sativa, Cynodon dactylon, Alhagi kirghisorum",
        "primary_livestock": "Dairy Cattle & Merino Sheep",
        "area_ha": 6420.0,
        "ndvi_by_month": [0.18, 0.23, 0.38, 0.52, 0.54, 0.45, 0.39, 0.35, 0.33, 0.28, 0.22, 0.19],
        "peak_biomass_kg_ha": 1290,
        "degradation_pressure": 43,
        "panorama": "/panoramas/aidar_shore_360.jpg",
        "panorama_yaw": 120,
        "waters": [
            ("syr_1", "South Mirzachul Canal", "river_canal", "perennial", [-0.026, 0.017]),
            ("syr_2", "Syrdarya Drainage Bore", "artesian_well", "perennial", [0.029, -0.018]),
        ],
    },
    {
        "id": "chimgan_bostanliq",
        "name": "Chimgan–Bostanliq Alpine Meadow",
        "province": "Tashkent (Bo'stonliq)",
        "biome": "High-Alpine Tian Shan Meadow",
        "center": [70.02, 41.54],
        "zoom": 11.2,
        "elevation_m": 2180,
        "slope_deg": 18.2,
        "soil_type": "Sub-Alpine Dark Brown Mountain",
        "dominant_flora": "Bromus inermis, Trifolium pratense, Festuca sulcata",
        "primary_livestock": "Steppe Horses & Highland Cattle",
        "area_ha": 4890.0,
        "ndvi_by_month": [0.15, 0.17, 0.28, 0.49, 0.71, 0.76, 0.68, 0.58, 0.46, 0.34, 0.22, 0.16],
        "peak_biomass_kg_ha": 2380,
        "degradation_pressure": 21,
        "panorama": "/panoramas/zaamin_alpine_360.jpg",
        "panorama_yaw": 140,
        "waters": [
            ("chm_1", "Beldersoy Glacial Stream", "mountain_spring", "perennial", [-0.018, 0.013]),
            ("chm_2", "Charvak Upper Inflow", "river_canal", "perennial", [0.022, -0.015]),
        ],
    },
    {
        "id": "kitab_ridge",
        "name": "Kitab–Shahrisabz Gissar Ridge",
        "province": "Kashkadarya (Kitob)",
        "biome": "Montane Red-Limestone Steppe",
        "center": [67.08, 39.12],
        "zoom": 11.0,
        "elevation_m": 1480,
        "slope_deg": 14.5,
        "soil_type": "Carbonate Mountain Brown Soil",
        "dominant_flora": "Pistacia vera, Elytrigia trichophora, Artemisia tenuisecta",
        "primary_livestock": "Hissar Sheep & Angora Goats",
        "area_ha": 5740.0,
        "ndvi_by_month": [0.18, 0.23, 0.39, 0.56, 0.62, 0.49, 0.37, 0.31, 0.30, 0.31, 0.24, 0.19],
        "peak_biomass_kg_ha": 1620,
        "degradation_pressure": 36,
        "panorama": "/panoramas/boysun_ridge_360.jpg",
        "panorama_yaw": 165,
        "waters": [
            ("ktb_1", "Qashqadaryo Upper Spring", "mountain_spring", "perennial", [-0.021, 0.016]),
            ("ktb_2", "Tahtaqoracha Catchment", "mountain_spring", "seasonal", [0.025, -0.015]),
        ],
    },
    {
        "id": "sherabad_steppe",
        "name": "Sherabad Southern Dry Piedmont",
        "province": "Surkhandarya (Sherobod)",
        "biome": "Subtropical Arid Ephemeral Steppe",
        "center": [67.02, 37.74],
        "zoom": 10.8,
        "elevation_m": 540,
        "slope_deg": 6.2,
        "soil_type": "Subtropical Light Sierozem",
        "dominant_flora": "Poa bulbosa, Carex pachystylis, Pistacia vera",
        "primary_livestock": "Hissar Sheep & Meat Goats",
        "area_ha": 7380.0,
        "ndvi_by_month": [0.20, 0.27, 0.44, 0.51, 0.42, 0.28, 0.21, 0.19, 0.21, 0.24, 0.22, 0.20],
        "peak_biomass_kg_ha": 980,
        "degradation_pressure": 54,
        "panorama": "/panoramas/boysun_ridge_360.jpg",
        "panorama_yaw": 265,
        "waters": [
            ("shr_1", "Sherobod River Weir", "river_canal", "perennial", [-0.027, 0.015]),
            ("shr_2", "Kugitang Piedmont Spring", "mountain_spring", "perennial", [0.031, -0.019]),
        ],
    },
    {
        "id": "chadak_highland",
        "name": "Chadak Kurama Mountain Yaylov",
        "province": "Namangan (Pop / Chodak)",
        "biome": "Montane Meadow-Orchard Steppe",
        "center": [71.06, 41.18],
        "zoom": 11.1,
        "elevation_m": 1820,
        "slope_deg": 15.6,
        "soil_type": "Mountain Brown Forest-Steppe",
        "dominant_flora": "Festuca pratensis, Juglans regia, Origanum tyttanthum",
        "primary_livestock": "Highland Cattle & Sheep",
        "area_ha": 4620.0,
        "ndvi_by_month": [0.16, 0.20, 0.34, 0.53, 0.68, 0.67, 0.58, 0.49, 0.41, 0.33, 0.24, 0.18],
        "peak_biomass_kg_ha": 2110,
        "degradation_pressure": 27,
        "panorama": "/panoramas/zaamin_alpine_360.jpg",
        "panorama_yaw": 45,
        "waters": [
            ("cdk_1", "Chodaksoy Mountain Stream", "mountain_spring", "perennial", [-0.018, 0.014]),
            ("cdk_2", "Guliston Spring Cistern", "mountain_spring", "perennial", [0.023, -0.016]),
        ],
    },
    {
        "id": "khanabad_meadow",
        "name": "Khanabad–Qoradaryo Piedmont",
        "province": "Andijan (Xonobod / Qo'rg'ontepa)",
        "biome": "Fergana Eastern Lush Foothill",
        "center": [72.94, 40.82],
        "zoom": 11.1,
        "elevation_m": 880,
        "slope_deg": 7.8,
        "soil_type": "Dark Irrigated Piedmont Sierozem",
        "dominant_flora": "Lolium perenne, Trifolium repens, Dactylis glomerata",
        "primary_livestock": "Dairy Cattle & Fergana Horses",
        "area_ha": 4380.0,
        "ndvi_by_month": [0.22, 0.27, 0.43, 0.61, 0.69, 0.65, 0.57, 0.51, 0.45, 0.38, 0.29, 0.24],
        "peak_biomass_kg_ha": 1960,
        "degradation_pressure": 29,
        "panorama": "/panoramas/khorezm_oasis_360.jpg",
        "panorama_yaw": 190,
        "waters": [
            ("khn_1", "Qoradaryo Headworks", "river_canal", "perennial", [-0.021, 0.013]),
            ("khn_2", "Kampirobod Foothill Spring", "mountain_spring", "perennial", [0.020, -0.015]),
        ],
    },
]


def rect_ring(cx: float, cy: float, dx: float, dy: float, jitter: float = 0.0) -> list[list[float]]:
    pts = [
        [round(cx - dx, 5), round(cy - dy + jitter, 5)],
        [round(cx + dx, 5), round(cy - dy - jitter * 0.6, 5)],
        [round(cx + dx + jitter * 0.5, 5), round(cy + dy, 5)],
        [round(cx - dx - jitter * 0.4, 5), round(cy + dy + jitter * 0.3, 5)],
    ]
    pts.append(pts[0])
    return pts


def build_paddocks(spec: dict) -> tuple[list[dict], list[list[float]], dict]:
    cx, cy = spec["center"]
    rx, ry = 0.056, 0.036
    outer_ring = rect_ring(cx, cy, rx, ry, jitter=0.004)
    quads = [
        ("A", -0.5, 0.5, 1.07, 45, "Prime Resting"),
        ("B", 0.5, 0.5, 0.96, 52, "Active Forage"),
        ("C", 0.5, -0.5, 1.03, 48, "Optimal Rotational"),
        ("D", -0.5, -0.5, 0.94, 58, "Recovery Reserve"),
    ]
    paddocks = []
    route = []
    p_area = round(spec["area_ha"] / 4.0, 1)
    peak_ndvi = max(spec["ndvi_by_month"])
    for code, sx, sy, mult, rest_d, tag in quads:
        pcx = round(cx + sx * rx * 0.96, 5)
        pcy = round(cy + sy * ry * 0.96, 5)
        pd_ndvi = [round(min(0.88, max(0.06, v * mult)), 3) for v in spec["ndvi_by_month"]]
        pd_bio = [
            round(spec["peak_biomass_kg_ha"] * (v / max(0.15, peak_ndvi)) * mult, 1)
            for v in spec["ndvi_by_month"]
        ]
        paddocks.append({
            "id": f"{spec['id']}_{code}",
            "code": code,
            "name": f"Paddock {code}",
            "center": [pcx, pcy],
            "area_ha": p_area,
            "ndvi_by_month": pd_ndvi,
            "biomass_kg_ha_by_month": pd_bio,
            "rest_recommended_days": rest_d,
            "condition_tag": tag,
            "geometry": {"type": "Polygon", "coordinates": [rect_ring(pcx, pcy, rx * 0.46, ry * 0.46)]},
        })
    # Route order: A -> C -> B -> D
    by_code = {p["code"]: p["center"] for p in paddocks}
    route = [by_code["A"], by_code["C"], by_code["B"], by_code["D"]]
    return paddocks, route, {"type": "Polygon", "coordinates": [outer_ring]}


def main() -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    existing_ids = {p["id"] for p in data["pastures"]}

    # Enrich existing 12 pastures with panorama & panorama_yaw
    for p in data["pastures"]:
        pano, yaw = EXISTING_PANORAMA_MAP.get(p["id"], ("/panoramas/nuratau_steppe_360.jpg", 0))
        p["panorama"] = pano
        p["panorama_yaw"] = yaw

    water_features = list((data.get("water_sources_geojson") or {}).get("features") or [])
    existing_water_ids = {f.get("id") for f in water_features}

    added = 0
    for spec in NEW_ZONES:
        if spec["id"] in existing_ids:
            continue
        paddocks, route, geom = build_paddocks(spec)
        cx, cy = spec["center"]
        waters = []
        for wid, wname, wkind, wstat, (dx, dy) in spec["waters"]:
            coords = [round(cx + dx, 5), round(cy + dy, 5)]
            wobj = {
                "id": wid,
                "pasture_id": spec["id"],
                "name": wname,
                "kind": wkind,
                "status": wstat,
                "coordinates": coords,
            }
            waters.append(wobj)
            if wid not in existing_water_ids:
                water_features.append({
                    "type": "Feature",
                    "id": wid,
                    "geometry": {"type": "Point", "coordinates": coords},
                    "properties": {
                        "id": wid,
                        "pasture_id": spec["id"],
                        "name": wname,
                        "kind": wkind,
                        "status": wstat,
                    },
                })
                existing_water_ids.add(wid)

        entry = {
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
            "area_ha": spec["area_ha"],
            "ndvi_by_month": spec["ndvi_by_month"],
            "peak_biomass_kg_ha": spec["peak_biomass_kg_ha"],
            "degradation_pressure": spec["degradation_pressure"],
            "panorama": spec["panorama"],
            "panorama_yaw": spec["panorama_yaw"],
            "rotation_order": ["A", "C", "B", "D"],
            "rotation_route": route,
            "waters": waters,
            "paddocks": paddocks,
            "geometry": geom,
        }
        data["pastures"].append(entry)
        added += 1

    data["version"] = "uz-pasture-v2.0"
    data["water_sources_geojson"] = {"type": "FeatureCollection", "features": water_features}
    DATA_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    total_paddocks = sum(len(p["paddocks"]) for p in data["pastures"])
    print(f"Updated dataset: {len(data['pastures'])} zones (+{added}), {total_paddocks} paddocks, {len(water_features)} waters.")


if __name__ == "__main__":
    main()
