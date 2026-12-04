"""AgroPulse Uzbekistan pasture analytics, rotational grazing scheduler, live Open-Meteo soil/weather client, and hackathon dataset importer."""
from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import re
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
BASE_DATASET_PATH = DATA_DIR / "pastures_uzbekistan.json"
SOIL_CACHE_TTL_S = 900  # 15 minutes


class PastureError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message

    def to_dict(self) -> dict[str, str]:
        return {"error": self.code, "message": self.message}


def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a))), 2)


def bearing_deg(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return round((math.degrees(math.atan2(y, x)) + 360.0) % 360.0, 1)


def ndvi_status_label(ndvi: float) -> str:
    if ndvi >= 0.55:
        return "Lush Meadow"
    if ndvi >= 0.35:
        return "Healthy Steppe"
    if ndvi >= 0.22:
        return "Moderate / Dry Transition"
    return "Sparse / Overgrazing Stress"


@dataclass
class SoilWeatherCacheEntry:
    fetched_at: float
    payload: dict[str, Any]


class PastureDataset:
    """In-memory query engine over a loaded pasture dataset (built-in or hackathon-uploaded)."""

    def __init__(self, raw: dict[str, Any]):
        self.raw = raw
        self.version: str = str(raw.get("version") or "uz-pasture-v1.0")
        self.status: str = str(raw.get("status") or "demo")
        self.is_demo: bool = self.status == "demo"
        self.title: str = str(raw.get("title") or "AgroPulse Uzbekistan")
        self.months: list[str] = list(raw.get("months") or [
            "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
        ])
        self.default_month_index: int = int(raw.get("default_month_index", 4))
        self.pastures: list[dict[str, Any]] = list(raw.get("pastures") or [])
        self.by_id: dict[str, dict[str, Any]] = {p["id"]: p for p in self.pastures}
        self.livestock_profiles: dict[str, dict[str, Any]] = dict(raw.get("livestock_profiles") or {})
        self.proper_use_factor: float = float((raw.get("method") or {}).get("proper_use_factor", 0.45))
        canonical = json.dumps(raw, sort_keys=True, ensure_ascii=False).encode("utf-8")
        self.fingerprint: str = hashlib.sha256(canonical).hexdigest()[:12]
        self.panorama_counts: dict[str, int] = {}
        for _p in self.pastures:
            _pan = str(_p.get("panorama") or "")
            if _pan:
                self.panorama_counts[_pan] = self.panorama_counts.get(_pan, 0) + 1
        self.default_water_observed_date: str | None = (
            raw.get("water_observed_date")
            or raw.get("updated_at")
            or ("2026-02-15" if self.is_demo else None)
        )
        self.provenance: dict[str, Any] = dict(raw.get("provenance") or {
            "source_kind": "built_in_demo" if self.is_demo else "uploaded_dataset",
            "from_user": [] if self.is_demo else ["pastures"],
            "computed": ["usable_forage_kg", "mean_biomass_kg_ha", "water_distance_km"],
            "synthesized": ["monthly_ndvi_profile", "paddock_subdivisions"] if self.is_demo else [],
            "missing": [],
        })

    def resolve_pasture(self, query: str) -> dict[str, Any]:
        q = (query or "").strip().lower()
        if not q:
            raise PastureError("pasture_not_found", "Pasture name or ID is required.")
        if q in self.by_id:
            return self.by_id[q]
        for p in self.pastures:
            if p["name"].lower() == q or p["province"].lower() == q:
                return p
        for p in self.pastures:
            if q in p["id"].lower() or q in p["name"].lower() or q in p["province"].lower():
                return p
        # Uzbek & Russian transliteration aliases for seamless multilingual AI tool calls
        aliases = [
            (("zomin", "заамин", "jizzax", "джизак"), "zaamin_alpine"),
            (("buxor", "бухар", "qorako", "коракул", "каракул"), "bukhara_karakul"),
            (("qizilqum", "кызылкум", "navoiy", "навои"), "central_kyzylkum"),
            (("nurota", "нурата", "нурота"), "nuratau_piedmont"),
            (("boysun", "байсун", "surxon", "сурхан"), "boysun_mountains"),
            (("ustyurt", "устюрт", "moynoq", "муйнак", "qoraqalp", "каракалп"), "ustyurt_muynak"),
            (("aydar", "айдар", "arnasoy", "арнасай"), "aidar_arnasay"),
            (("xorazm", "хорезм", "urganch", "ургенч"), "khorezm_oasis"),
            (("farg", "ферган", "sox", "сох"), "fergana_piedmont"),
            (("chimg", "чимган", "bostan", "toshkent", "ташкент"), "chimgan_bostanlyk"),
            (("qashqa", "кашкадар", "guzor", "гузар"), "guzor_steppe"),
            (("samarq", "самарканд", "qo'shrabot", "кошрабат"), "kushrabat_steppe"),
            (("qamchiq", "камчик", "namang", "наманган"), "kamchik_pap"),
            (("andij", "андижан"), "andijan_foothills"),
            (("sirdar", "сырдар", "mirzacho", "мирзачул"), "sirdarya_mirzachul"),
        ]
        for keys, pid in aliases:
            if any(k in q for k in keys) and pid in self.by_id:
                return self.by_id[pid]
        raise PastureError("pasture_not_found", f"No Uzbekistan pasture matches '{query}'.")

    def clamp_month(self, month_index: int | None) -> int:
        if month_index is None:
            return self.default_month_index
        return max(0, min(len(self.months) - 1, int(month_index)))

    def _normalize_water(self, w: dict[str, Any], plon: float, plat: float) -> dict[str, Any]:
        status = str(w.get("status") or "unknown").strip().lower()
        seasonality = str(
            w.get("seasonality")
            or (
                "year_round" if status == "perennial"
                else ("spring_early_summer" if status == "seasonal" else ("depleted" if status == "dry" else "unknown"))
            )
        )
        observed_date = w.get("observed_date") or w.get("last_observed") or self.default_water_observed_date
        source_type = str(w.get("source_type") or w.get("kind") or "unknown")
        usable_for_drinking = False if status == "dry" else bool(w.get("usable_for_drinking", status in ("perennial", "seasonal")))
        is_dry = status == "dry" or not usable_for_drinking
        dist = haversine_km(plon, plat, w["coordinates"][0], w["coordinates"][1])
        return {
            **w,
            "status": status,
            "seasonality": seasonality,
            "observed_date": observed_date,
            "source_type": source_type,
            "usable_for_drinking": usable_for_drinking,
            "is_dry": is_dry,
            "distance_km": dist,
            "distance_origin": "pasture_centroid",
            "origin_coordinates": [plon, plat],
            "measurement_method": "geodesic_haversine_straight_line",
        }

    def water_assessment(self, pasture: dict[str, Any]) -> dict[str, Any]:
        plon, plat = pasture["center"]
        normalized = [self._normalize_water(w, plon, plat) for w in (pasture.get("waters") or [])]
        usable = [w for w in normalized if not w["is_dry"]]
        dry = [w for w in normalized if w["is_dry"]]
        best_usable = min(usable, key=lambda w: w["distance_km"]) if usable else None
        best_dry = min(dry, key=lambda w: w["distance_km"]) if dry else None
        if not normalized:
            availability = "no_data"
        elif best_usable is None:
            availability = "only_dry_sources"
        elif best_usable["status"] == "seasonal":
            availability = "seasonal_only"
        else:
            availability = "available"
        return {
            "nearest_water": best_usable,
            "nearest_dry_water": best_dry,
            "water_availability_status": availability,
            "waters": normalized,
        }

    def nearest_water(self, pasture: dict[str, Any]) -> dict[str, Any] | None:
        return self.water_assessment(pasture)["nearest_water"]

    def pasture_snapshot(self, pasture_id: str, month_index: int | None = None) -> dict[str, Any]:
        p = self.resolve_pasture(pasture_id)
        m = self.clamp_month(month_index)
        ndvi = float(p["ndvi_by_month"][m])
        paddocks_out = []
        total_forage_kg = 0.0
        for pd in p.get("paddocks", []):
            p_ndvi = float(pd["ndvi_by_month"][m])
            p_bio = float(pd["biomass_kg_ha_by_month"][m])
            usable_kg = round(float(pd["area_ha"]) * p_bio * self.proper_use_factor, 1)
            total_forage_kg += usable_kg
            paddocks_out.append({
                "id": pd["id"],
                "code": pd["code"],
                "name": pd["name"],
                "area_ha": pd["area_ha"],
                "center": pd["center"],
                "ndvi": p_ndvi,
                "biomass_kg_ha": p_bio,
                "usable_forage_kg": usable_kg,
                "rest_recommended_days": pd["rest_recommended_days"],
                "condition_tag": pd["condition_tag"],
            })
        mean_bio = round(
            sum(pd["biomass_kg_ha"] * pd["area_ha"] for pd in paddocks_out) / max(1.0, p["area_ha"]), 1
        ) if paddocks_out else float(p.get("peak_biomass_kg_ha", 0))
        water_info = self.water_assessment(p)
        nw = water_info["nearest_water"]
        pan = p.get("panorama", "/panoramas/nuratau_steppe_360.jpg")
        pan_is_rep = bool(p.get("panorama_is_representative") or self.panorama_counts.get(pan, 0) > 1 or not self.is_demo)
        prov = p.get("provenance") or {
            "source_kind": "built_in_demo" if self.is_demo else "uploaded_dataset",
            "from_user": [] if self.is_demo else ["geometry_or_coords"],
            "computed": ["usable_forage_kg", "mean_biomass_kg_ha", "water_distance_km"],
            "synthesized": ["monthly_ndvi_profile", "paddock_subdivisions"] if self.is_demo else [],
            "missing": ["water_sources"] if water_info["water_availability_status"] == "no_data" else [],
            "paddocks_are_schematic": False,
            "ndvi_curve_is_synthesized": False,
            "water_is_missing": water_info["water_availability_status"] == "no_data",
        }
        return {
            "ok": True,
            "pasture_id": p["id"],
            "name": p["name"],
            "province": p["province"],
            "biome": p["biome"],
            "center": p["center"],
            "zoom": p.get("zoom", 11.2),
            "elevation_m": p["elevation_m"],
            "slope_deg": p["slope_deg"],
            "soil_type": p["soil_type"],
            "dominant_flora": p["dominant_flora"],
            "primary_livestock": p["primary_livestock"],
            "area_ha": p["area_ha"],
            "panorama": pan,
            "panorama_yaw": float(p.get("panorama_yaw", 0)),
            "panorama_is_representative": pan_is_rep,
            "month_index": m,
            "month_label": self.months[m],
            "ndvi": ndvi,
            "condition": ndvi_status_label(ndvi),
            "mean_biomass_kg_ha": mean_bio,
            "usable_forage_kg": round(total_forage_kg, 1),
            "degradation_pressure": p["degradation_pressure"],
            "ndvi_by_month": p["ndvi_by_month"],
            "rotation_order": p["rotation_order"],
            "rotation_route": p["rotation_route"],
            "nearest_water": nw,
            "nearest_dry_water": water_info["nearest_dry_water"],
            "water_availability_status": water_info["water_availability_status"],
            "waters": water_info["waters"],
            "paddocks": paddocks_out,
            "provenance": prov,
            "dataset_status": self.status,
            "dataset_version": self.version,
        }

    def list_pastures(self, month_index: int | None = None) -> list[dict[str, Any]]:
        m = self.clamp_month(month_index)
        rows = []
        for p in self.pastures:
            snap = self.pasture_snapshot(p["id"], m)
            rows.append({
                "id": p["id"],
                "name": p["name"],
                "province": p["province"],
                "biome": p["biome"],
                "center": p["center"],
                "zoom": p.get("zoom", 11.2),
                "elevation_m": p["elevation_m"],
                "area_ha": p["area_ha"],
                "panorama": snap["panorama"],
                "panorama_yaw": snap["panorama_yaw"],
                "panorama_is_representative": snap["panorama_is_representative"],
                "ndvi": snap["ndvi"],
                "condition": snap["condition"],
                "mean_biomass_kg_ha": snap["mean_biomass_kg_ha"],
                "usable_forage_kg": snap["usable_forage_kg"],
                "degradation_pressure": p["degradation_pressure"],
                "nearest_water_km": snap["nearest_water"]["distance_km"] if snap["nearest_water"] else None,
                "water_availability_status": snap["water_availability_status"],
                "provenance": snap["provenance"],
            })
        return rows

    def geo_payload(self, month_index: int | None = None) -> dict[str, Any]:
        m = self.clamp_month(month_index)
        country = self.raw.get("country") or {}
        border_rings = country.get("border_rings") or (
            [country["border_ring"]] if country.get("border_ring") else []
        )
        pasture_features = []
        paddock_features = []
        route_features = []
        for p in self.pastures:
            ndvi = float(p["ndvi_by_month"][m])
            pasture_features.append({
                "type": "Feature",
                "id": p["id"],
                "geometry": p["geometry"],
                "properties": {
                    "id": p["id"],
                    "name": p["name"],
                    "province": p["province"],
                    "biome": p["biome"],
                    "ndvi": ndvi,
                    "elevation_m": p["elevation_m"],
                    "area_ha": p["area_ha"],
                    "degradation_pressure": p["degradation_pressure"],
                    "condition": ndvi_status_label(ndvi),
                },
            })
            for pd in p.get("paddocks", []):
                p_ndvi = float(pd["ndvi_by_month"][m])
                p_bio = float(pd["biomass_kg_ha_by_month"][m])
                paddock_features.append({
                    "type": "Feature",
                    "id": pd["id"],
                    "geometry": pd["geometry"],
                    "properties": {
                        "id": pd["id"],
                        "pasture_id": p["id"],
                        "code": pd["code"],
                        "name": pd["name"],
                        "area_ha": pd["area_ha"],
                        "ndvi": p_ndvi,
                        "biomass_kg_ha": p_bio,
                        "extrude_m": round(p_ndvi * 480 + 40, 1),
                    },
                })
            if len(p.get("rotation_route") or []) >= 2:
                route_features.append({
                    "type": "Feature",
                    "id": f"route_{p['id']}",
                    "geometry": {"type": "LineString", "coordinates": p["rotation_route"]},
                    "properties": {
                        "pasture_id": p["id"],
                        "order": " -> ".join(p["rotation_order"]),
                    },
                })
        return {
            "dataset_version": self.version,
            "month_index": m,
            "month_label": self.months[m],
            "country_border": {
                "type": "FeatureCollection",
                "features": [{
                    "type": "Feature",
                    "id": "uzbekistan_border",
                    "geometry": {"type": "MultiLineString", "coordinates": border_rings},
                    "properties": {"name": "Uzbekistan"},
                }],
            },
            "pastures": {"type": "FeatureCollection", "features": pasture_features},
            "paddocks": {"type": "FeatureCollection", "features": paddock_features},
            "rotation_routes": {"type": "FeatureCollection", "features": route_features},
            "waters": self.raw.get("water_sources_geojson", {"type": "FeatureCollection", "features": []}),
        }

    def simulate_grazing(
        self,
        pasture_id: str,
        livestock_type: str = "sheep_goat",
        head_count: int = 350,
        month_index: int | None = None,
        rain_delta_pct: float = 0.0,
        temp_delta_c: float = 0.0,
    ) -> dict[str, Any]:
        snap = self.pasture_snapshot(pasture_id, month_index)
        lt = (livestock_type or "sheep_goat").strip().lower()
        profile = self.livestock_profiles.get(lt) or next(iter(self.livestock_profiles.values()), {
            "id": "sheep_goat", "label": "Sheep & Goats", "daily_dm_kg_per_head": 1.8, "ae_equivalent": 0.15, "water_l_per_day": 5.5
        })
        heads = max(10, min(25000, int(head_count)))
        rain_d = max(-60.0, min(40.0, float(rain_delta_pct or 0.0)))
        temp_d = max(-2.0, min(5.0, float(temp_delta_c or 0.0)))
        stress_factor = max(0.35, min(1.35, round(1.0 + (rain_d / 100.0) * 0.65 - max(0.0, temp_d) * 0.06, 3)))

        daily_dm_kg = round(heads * float(profile["daily_dm_kg_per_head"]), 1)
        daily_water_l = round(heads * float(profile.get("water_l_per_day", 6.0)), 1)
        ae_total = round(heads * float(profile.get("ae_equivalent", 0.15)), 1)
        usable_total = round(float(snap["usable_forage_kg"]) * stress_factor, 1)
        per_head_dm = max(0.1, float(profile["daily_dm_kg_per_head"]))
        max_sustainable_heads = max(0, int(math.floor((usable_total / 30.0) / per_head_dm)))
        safe_daily_demand = max(0.1, daily_dm_kg)
        total_exact_days = round(usable_total / safe_daily_demand, 2)
        total_exact_hours = round((usable_total / safe_daily_demand) * 24.0, 1)

        schedule = []
        excluded_paddocks = []
        total_days = 0
        raw_total_days = 0
        seasonal_cap_days = 120
        # Sort paddocks by current month usable forage descending for smart rotation
        ordered_paddocks = sorted(snap["paddocks"], key=lambda pd: pd["usable_forage_kg"], reverse=True)
        for pd in ordered_paddocks:
            pd_usable = round(float(pd["usable_forage_kg"]) * stress_factor, 1)
            exact_pd_days = pd_usable / safe_daily_demand
            exact_pd_hours = round(exact_pd_days * 24.0, 1)
            raw_days = int(math.floor(exact_pd_days))
            paddock_load_pct = round(min(999.0, (daily_dm_kg * 30.0 / max(1.0, pd_usable)) * 100.0), 1)
            if raw_days < 1:
                excluded_paddocks.append({
                    "paddock_id": pd["id"],
                    "code": pd["code"],
                    "name": pd["name"],
                    "area_ha": pd["area_ha"],
                    "usable_forage_kg": pd_usable,
                    "sustainable_days": 0,
                    "exact_days": round(exact_pd_days, 2),
                    "exact_hours": exact_pd_hours,
                    "paddock_load_pct": paddock_load_pct,
                    "reason": "below_single_full_day_forage",
                })
                continue
            raw_total_days += raw_days
            # Rotational best practice caps any single paddock pass at 30 days to protect root crowns
            days = min(30, raw_days)
            start_day = total_days + 1
            end_day = total_days + days
            total_days = end_day
            schedule.append({
                "step": len(schedule) + 1,
                "paddock_id": pd["id"],
                "code": pd["code"],
                "name": pd["name"],
                "area_ha": pd["area_ha"],
                "usable_forage_kg": pd_usable,
                "sustainable_days": days,
                "exact_days": round(exact_pd_days, 2),
                "exact_hours": exact_pd_hours,
                "paddock_load_pct": round(min(100.0, paddock_load_pct), 1),
                "day_window": f"Day {start_day}–{end_day}",
                "move_by_day": end_day,
                "rest_days_after": pd["rest_recommended_days"],
            })

        load_ratio = (
            round(heads / max_sustainable_heads, 2)
            if max_sustainable_heads > 0
            else round((daily_dm_kg * 30.0) / max(1.0, usable_total), 2)
        )
        season_util_pct = round(min(100.0, (daily_dm_kg * seasonal_cap_days / max(1.0, usable_total)) * 100.0), 1)
        if total_days >= 90 and load_ratio <= 0.85 and schedule:
            risk_level = "optimal"
            recommendation = (
                f"Full {total_days}-day rotational season secured: {heads} {profile['label']} utilize {season_util_pct}% of "
                f"usable forage across {len(schedule)} paddocks (30d safe ceiling: {max_sustainable_heads:,} head)."
            )
        elif total_days >= 30 and schedule:
            risk_level = "caution"
            recommendation = (
                f"Active rotation required: move herd from {schedule[0]['name']} by Day {schedule[0]['move_by_day']} "
                f"({total_days}-day total window) to preserve 55% perennial root crowns."
            )
        elif total_days == 0 or not schedule:
            risk_level = "overgrazing_alert"
            recommendation = (
                f"Zero full grazing days available: {heads:,} {profile['label']} require {daily_dm_kg:,.1f} kg/day, exceeding "
                f"every paddock's usable forage (zone total {usable_total:,.1f} kg = {total_exact_days:.2f} d / "
                f"{total_exact_hours:.1f} h; 30d safe ceiling: {max_sustainable_heads:,} head). Relocate or hand-feed immediately."
            )
        else:
            risk_level = "overgrazing_alert"
            recommendation = (
                f"Overgrazing threshold! {heads} {profile['label']} exceed monthly carrying capacity ({max_sustainable_heads} max/30d). "
                f"Reduce stocking by {max(10, round((1 - 1 / max(1.01, load_ratio)) * 100))}% or rotate out after {total_days} days "
                f"({total_exact_hours:.1f} h total forage margin)."
            )

        baseline_days = total_days
        if stress_factor != 1.0:
            baseline_days = int(
                self.simulate_grazing(pasture_id, livestock_type, heads, month_index, 0.0, 0.0)["total_sustainable_days"]
            )

        return {
            "ok": True,
            "result_id": f"sim_{uuid.uuid4().hex[:8]}",
            "pasture_id": snap["pasture_id"],
            "pasture_name": snap["name"],
            "province": snap["province"],
            "month_label": snap["month_label"],
            "month_index": snap["month_index"],
            "livestock_type": profile["id"],
            "livestock_label": profile["label"],
            "head_count": heads,
            "animal_units_ae": ae_total,
            "daily_forage_demand_kg": daily_dm_kg,
            "daily_water_demand_liters": daily_water_l,
            "usable_forage_kg": usable_total,
            "total_sustainable_days": total_days,
            "total_usable_exact_days": total_exact_days,
            "total_usable_exact_hours": total_exact_hours,
            "baseline_sustainable_days": baseline_days,
            "climate_stress_factor": stress_factor,
            "rain_delta_pct": rain_d,
            "temp_delta_c": temp_d,
            "first_paddock_move_days": schedule[0]["sustainable_days"] if schedule else 0,
            "max_recommended_heads_30d": max_sustainable_heads,
            "stocking_load_ratio": load_ratio,
            "risk_level": risk_level,
            "recommendation": recommendation,
            "rotation_schedule": schedule,
            "excluded_paddocks": excluded_paddocks,
            "nearest_water": snap["nearest_water"],
            "nearest_dry_water": snap["nearest_dry_water"],
            "water_availability_status": snap["water_availability_status"],
            "provenance": snap["provenance"],
            "proper_use_factor": self.proper_use_factor,
            "dataset_status": self.status,
            "dataset_version": self.version,
        }

    def compare_pastures(self, id_a: str, id_b: str, month_index: int | None = None) -> dict[str, Any]:
        m = self.clamp_month(month_index)
        a = self.pasture_snapshot(id_a, m)
        b = self.pasture_snapshot(id_b, m)
        ndvi_diff = round(a["ndvi"] - b["ndvi"], 3)
        forage_diff = round(a["usable_forage_kg"] - b["usable_forage_kg"], 1)
        higher = a["name"] if ndvi_diff >= 0 else b["name"]
        return {
            "ok": True,
            "month_label": self.months[m],
            "month_index": m,
            "a": a,
            "b": b,
            "ndvi_diff": ndvi_diff,
            "forage_diff_kg": forage_diff,
            "healthier_pasture": higher,
            "summary": (
                f"In {self.months[m]}, {a['name']} records NDVI {a['ndvi']:.2f} ({a['usable_forage_kg']:,.0f} kg usable DM) "
                f"versus {b['name']} at NDVI {b['ndvi']:.2f} ({b['usable_forage_kg']:,.0f} kg usable DM)."
            ),
            "dataset_status": self.status,
            "dataset_version": self.version,
        }

    def rank_pastures(self, metric: str = "ndvi", order: str = "best", month_index: int | None = None, limit: int = 5) -> dict[str, Any]:
        m = self.clamp_month(month_index)
        rows = self.list_pastures(m)
        key = "degradation_pressure" if metric == "degradation" else (
            "usable_forage_kg" if metric == "forage" else "ndvi"
        )
        reverse = (order != "worst") if metric != "degradation" else (order == "worst")
        sorted_rows = sorted(rows, key=lambda r: r[key], reverse=reverse)
        return {
            "ok": True,
            "month_label": self.months[m],
            "metric": metric,
            "order": order,
            "ranked": sorted_rows[:max(1, min(12, limit))],
            "dataset_status": self.status,
            "dataset_version": self.version,
        }

    def nearest_pasture_by_coords(self, lat: float, lon: float) -> dict[str, Any]:
        """Resolve GPS coordinates to the nearest pasture zone center."""
        best = self.pastures[0]
        best_km = float("inf")
        for p in self.pastures:
            d = haversine_km(lon, lat, float(p["center"][0]), float(p["center"][1]))
            if d < best_km:
                best_km = d
                best = p
        return {"pasture": best, "distance_km": round(best_km, 2)}

    def compute_migration_routes(
        self,
        pasture_id: str,
        month_index: int | None = None,
        livestock_type: str = "sheep_goat",
        head_count: int = 350,
        limit: int = 3,
    ) -> dict[str, Any]:
        """Rank potable-water + forage-safe destination zones and build corridor waypoints."""
        m = self.clamp_month(month_index)
        origin = self.pasture_snapshot(pasture_id, m)
        origin_sim = self.simulate_grazing(origin["pasture_id"], livestock_type, head_count, m)
        orig_lon, orig_lat = float(origin["center"][0]), float(origin["center"][1])
        lt = origin_sim["livestock_type"]
        daily_walk_km = 14.0 if lt == "sheep_goat" else (12.0 if lt == "cattle" else 22.0)

        all_potable: list[dict[str, Any]] = []
        for pz in self.pastures:
            for w in self.water_assessment(pz)["waters"]:
                if not w["is_dry"] and isinstance(w.get("coordinates"), list) and len(w["coordinates"]) >= 2:
                    all_potable.append({"name": w["name"], "coords": w["coordinates"], "status": w["status"]})

        candidates: list[dict[str, Any]] = []
        for cand in self.pastures:
            cid = cand["id"]
            if cid == origin["pasture_id"]:
                continue
            csnap = self.pasture_snapshot(cid, m)
            csim = self.simulate_grazing(cid, lt, head_count, m)
            clon, clat = float(csnap["center"][0]), float(csnap["center"][1])
            dist_km = haversine_km(orig_lon, orig_lat, clon, clat)
            travel_days = max(1, math.ceil(dist_km / daily_walk_km))
            nw = csnap.get("nearest_water")
            has_potable = nw is not None
            gain_days = int(csim["total_sustainable_days"]) - int(origin_sim["total_sustainable_days"])
            score = (
                (1000.0 if has_potable else 0.0)
                + min(120, int(csim["total_sustainable_days"])) * 4.5
                + float(csnap["ndvi"]) * 180.0
                - dist_km * 0.45
                - float(csnap["degradation_pressure"]) * 0.5
            )
            mid_lon, mid_lat = (orig_lon + clon) / 2.0, (orig_lat + clat) / 2.0
            waypoints: list[dict[str, Any]] = []
            scored_wp = []
            for wp in all_potable:
                wlon, wlat = float(wp["coords"][0]), float(wp["coords"][1])
                d_orig = haversine_km(orig_lon, orig_lat, wlon, wlat)
                d_dest = haversine_km(clon, clat, wlon, wlat)
                d_mid = haversine_km(mid_lon, mid_lat, wlon, wlat)
                if d_orig > 12.0 and d_dest > 12.0 and (d_orig + d_dest) <= max(dist_km * 1.28, dist_km + 35.0):
                    scored_wp.append((d_mid, wp))
            scored_wp.sort(key=lambda t: t[0])
            for _, wp in scored_wp[:2]:
                waypoints.append({"name": wp["name"], "coordinates": wp["coords"], "status": wp["status"]})
            waypoints.sort(key=lambda wp: haversine_km(orig_lon, orig_lat, wp["coordinates"][0], wp["coordinates"][1]))
            corridor_coords = [[orig_lon, orig_lat], *[w["coordinates"] for w in waypoints], [clon, clat]]

            candidates.append({
                "rank": 0,
                "pasture_id": cid,
                "pasture_name": csnap["name"],
                "province": csnap["province"],
                "center": csnap["center"],
                "distance_km": dist_km,
                "travel_days": travel_days,
                "dest_ndvi": csnap["ndvi"],
                "dest_elevation_m": csnap["elevation_m"],
                "dest_usable_forage_kg": csnap["usable_forage_kg"],
                "dest_sustainable_days": csim["total_sustainable_days"],
                "gain_days": gain_days,
                "has_potable_water": has_potable,
                "water_name": nw["name"] if nw else (csnap["nearest_dry_water"]["name"] if csnap.get("nearest_dry_water") else "N/A"),
                "water_distance_km": nw["distance_km"] if nw else None,
                "water_status": csnap["water_availability_status"],
                "water_stops": waypoints,
                "corridor_coords": corridor_coords,
                "_score": score,
            })

        candidates.sort(key=lambda x: x["_score"], reverse=True)
        top_n = max(1, min(6, int(limit)))
        top_routes = []
        for idx, item in enumerate(candidates[:top_n], 1):
            item.pop("_score", None)
            item["rank"] = idx
            top_routes.append(item)

        return {
            "ok": True,
            "origin": {
                "pasture_id": origin["pasture_id"],
                "pasture_name": origin["name"],
                "province": origin["province"],
                "center": origin["center"],
                "ndvi": origin["ndvi"],
                "elevation_m": origin["elevation_m"],
                "sustainable_days": origin_sim["total_sustainable_days"],
                "water_availability_status": origin["water_availability_status"],
                "nearest_water": origin.get("nearest_water"),
                "nearest_dry_water": origin.get("nearest_dry_water"),
            },
            "month_index": m,
            "month_label": self.months[m],
            "livestock_type": lt,
            "head_count": origin_sim["head_count"],
            "routes": top_routes,
            "dataset_version": self.version,
        }

    def economics_analysis(
        self,
        pasture_id: str,
        livestock_type: str = "sheep_goat",
        head_count: int = 350,
        month_index: int | None = None,
        hay_price_usd_ton: float = 145.0,
        uzs_per_usd: float = 12850.0,
    ) -> dict[str, Any]:
        sim = self.simulate_grazing(pasture_id, livestock_type, head_count, month_index)
        daily_tons = sim["daily_forage_demand_kg"] / 1000.0
        daily_hay_usd = round(daily_tons * hay_price_usd_ton, 2)
        monthly_hay_usd = round(daily_hay_usd * min(30, sim["total_sustainable_days"]), 1)
        usable_tons = sim["usable_forage_kg"] / 1000.0
        total_forage_asset_usd = round(usable_tons * hay_price_usd_ton, 1)
        # Rotational rest yields ~22% higher season longevity vs continuous overgrazing degradation
        rotational_bonus_usd = round(total_forage_asset_usd * 0.22, 1)
        total_area_ha = sum(float(s.get("area_ha", 0)) for s in sim.get("rotation_schedule") or [])
        if total_area_ha <= 0:
            snap = self.pasture_snapshot(pasture_id, month_index)
            total_area_ha = sum(float(pd.get("area_ha", 0)) for pd in snap.get("paddocks") or []) or float(snap.get("area_ha", 0))
        overgrazing_penalty_usd = 0.0 if sim["risk_level"] == "optimal" else round(total_area_ha * 18.5, 1)
        return {
            "ok": True,
            "pasture_id": sim["pasture_id"],
            "pasture_name": sim["pasture_name"],
            "month_label": sim["month_label"],
            "livestock_label": sim["livestock_label"],
            "head_count": sim["head_count"],
            "hay_price_usd_ton": hay_price_usd_ton,
            "uzs_per_usd": uzs_per_usd,
            "daily_feed_replacement_usd": daily_hay_usd,
            "daily_feed_replacement_uzs": int(round(daily_hay_usd * uzs_per_usd)),
            "monthly_hay_saved_usd": monthly_hay_usd,
            "monthly_hay_saved_uzs": int(round(monthly_hay_usd * uzs_per_usd)),
            "total_usable_forage_value_usd": total_forage_asset_usd,
            "rotational_regrowth_dividend_usd": rotational_bonus_usd,
            "avoidable_degradation_risk_usd": overgrazing_penalty_usd,
            "sustainable_days": sim["total_sustainable_days"],
            "exact_days": sim["total_usable_exact_days"],
            "sustainable_hours": sim["total_usable_exact_hours"],
            "risk_level": sim["risk_level"],
            "dataset_status": self.status,
        }

    def field_waypoints(self, pasture_id: str, month_index: int | None = None) -> dict[str, Any]:
        snap = self.pasture_snapshot(pasture_id, month_index)
        paddocks = snap["paddocks"]
        waters = snap["waters"]
        raw_nodes: list[dict[str, Any]] = []

        if paddocks:
            raw_nodes.append({
                "id": f"{snap['pasture_id']}_wp_0",
                "title": f"{paddocks[0]['name']} — Prime Entry Gate",
                "role": "Grazing Entry",
                "coordinates": paddocks[0]["center"],
                "elevation_m": snap["elevation_m"],
                "ndvi": paddocks[0]["ndvi"],
                "note": f"{paddocks[0]['area_ha']} ha standing crop, {paddocks[0]['biomass_kg_ha']} kg DM/ha.",
            })
        if len(paddocks) >= 2:
            raw_nodes.append({
                "id": f"{snap['pasture_id']}_wp_1",
                "title": f"{paddocks[1]['name']} — Rotational Corridor",
                "role": "Mid-Slope Steppe",
                "coordinates": paddocks[1]["center"],
                "elevation_m": snap["elevation_m"] + 38,
                "ndvi": paddocks[1]["ndvi"],
                "note": f"Rotational rest window: {paddocks[1]['rest_recommended_days']} days after move.",
            })
        usable_waters = [w for w in waters if not w.get("is_dry")]
        if usable_waters:
            raw_nodes.append({
                "id": f"{snap['pasture_id']}_wp_2",
                "title": f"{usable_waters[0]['name']} ({str(usable_waters[0].get('kind') or 'water').replace('_', ' ')})",
                "role": "Watering Basin",
                "coordinates": usable_waters[0]["coordinates"],
                "elevation_m": max(40, snap["elevation_m"] - 65),
                "ndvi": round(min(0.88, snap["ndvi"] + 0.05), 3),
                "note": f"Water status: {usable_waters[0]['status']} ({usable_waters[0].get('seasonality', 'unknown')}, obs: {usable_waters[0].get('observed_date') or 'unspecified'}).",
            })
        elif waters:
            raw_nodes.append({
                "id": f"{snap['pasture_id']}_wp_2",
                "title": f"{waters[0]['name']} — DRY / Non-potable",
                "role": "Dry Basin Alert",
                "coordinates": waters[0]["coordinates"],
                "elevation_m": max(40, snap["elevation_m"] - 65),
                "ndvi": round(max(0.05, snap["ndvi"] - 0.03), 3),
                "note": f"Source reported DRY / unusable for drinking (obs: {waters[0].get('observed_date') or 'unspecified'}). Bring water bowsers.",
            })
        if len(paddocks) >= 3:
            raw_nodes.append({
                "id": f"{snap['pasture_id']}_wp_3",
                "title": f"{paddocks[2]['name']} — Ridge Overlook",
                "role": "Panorama Crest",
                "coordinates": paddocks[2]["center"],
                "elevation_m": snap["elevation_m"] + 85,
                "ndvi": paddocks[2]["ndvi"],
                "note": f"Dominant flora: {snap['dominant_flora']}.",
            })
        raw_nodes.append({
            "id": f"{snap['pasture_id']}_wp_center",
            "title": f"{snap['name']} Central Hub",
            "role": "Basin Overview",
            "coordinates": snap["center"],
            "elevation_m": snap["elevation_m"] + 18,
            "ndvi": snap["ndvi"],
            "note": f"Biome: {snap['biome']} · Soil: {snap['soil_type']}.",
        })

        waypoints = []
        for idx, node in enumerate(raw_nodes):
            nxt = raw_nodes[(idx + 1) % len(raw_nodes)]
            prv = raw_nodes[(idx - 1) % len(raw_nodes)]
            lon1, lat1 = node["coordinates"]
            lon2, lat2 = nxt["coordinates"]
            dist_next_m = int(round(haversine_km(lon1, lat1, lon2, lat2) * 1000))
            waypoints.append({
                **node,
                "index": idx,
                "bearing_deg": bearing_deg(lon1, lat1, lon2, lat2),
                "next_id": nxt["id"],
                "next_title": nxt["title"],
                "next_distance_m": dist_next_m,
                "prev_id": prv["id"],
                "prev_title": prv["title"],
            })

        return {
            "ok": True,
            "pasture_id": snap["pasture_id"],
            "pasture_name": snap["name"],
            "province": snap["province"],
            "month_label": snap["month_label"],
            "imagery_source": "AWS Terrarium 3D DEM + Esri World Imagery (no Google/Yandex car Street View exists inside rural pastures)",
            "waypoints": waypoints,
        }

    def science_profile(
        self,
        pasture_id: str,
        month_index: int | None = None,
        soil_weather: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        snap = self.pasture_snapshot(pasture_id, month_index)
        p = self.resolve_pasture(pasture_id)
        ndvi = float(snap["ndvi"])
        slope = float(snap["slope_deg"])

        sm0 = float((soil_weather or {}).get("soil_moisture_0_7cm_m3") or 0.23)
        sm28 = float((soil_weather or {}).get("soil_moisture_7_28cm_m3") or 0.25)
        et0 = float((soil_weather or {}).get("mean_et0_mm_day") or 3.2)
        precip5 = float((soil_weather or {}).get("forecast_precip_5d_mm") or 1.2)

        wilting_point = 0.11
        field_capacity = 0.34
        avail_water_pct = round(max(0.0, min(100.0, ((sm0 - wilting_point) / (field_capacity - wilting_point)) * 100.0)), 1)
        organic_carbon = round(0.75 + ndvi * 2.45 + (snap["elevation_m"] / 4000.0), 2)
        bulk_density = round(max(1.12, 1.56 - organic_carbon * 0.08), 2)
        erosion_base = round((0.45 + slope * 0.22) * (1.35 - min(0.85, ndvi)), 2)
        water_balance_mm_day = round(precip5 / 5.0 - et0, 2)

        # 12-month standing forage biomass across paddocks
        monthly_biomass = []
        paddocks = p.get("paddocks") or []
        for mi, m_lbl in enumerate(self.months):
            if paddocks:
                avg_b = sum(float(pd["biomass_kg_ha_by_month"][mi]) for pd in paddocks) / len(paddocks)
            else:
                avg_b = float(p.get("peak_biomass_kg_ha", 1000)) * (float(p["ndvi_by_month"][mi]) / max(0.1, max(p["ndvi_by_month"])))
            monthly_biomass.append({
                "month": m_lbl,
                "ndvi": float(p["ndvi_by_month"][mi]),
                "biomass_kg_ha": round(avg_b, 1),
            })

        regimes = [
            {"id": "light", "label": "25% Light Grazing", "stress": 0.25, "residual_canopy_pct": round(min(98.0, 82.0 + ndvi * 14), 1), "root_depth_cm": round(46 + ndvi * 16), "erosion_mult": 0.65, "recovery_months": 0.5, "verdict": "Under-utilized · Max Carbon"},
            {"id": "optimal", "label": "45% Optimal PUF", "stress": 0.45, "residual_canopy_pct": round(min(90.0, 64.0 + ndvi * 16), 1), "root_depth_cm": round(38 + ndvi * 15), "erosion_mult": 1.0, "recovery_months": 1.3, "verdict": "AgroPulse Recommended Standard"},
            {"id": "heavy", "label": "70% Heavy Stocking", "stress": 0.70, "residual_canopy_pct": round(max(18.0, 34.0 + ndvi * 12), 1), "root_depth_cm": round(21 + ndvi * 8), "erosion_mult": 2.4, "recovery_months": 5.5, "verdict": "Root Crown Stress Warning"},
            {"id": "severe", "label": "90% Severe Overgrazing", "stress": 0.90, "residual_canopy_pct": round(max(8.0, 12.0 + ndvi * 8), 1), "root_depth_cm": round(12 + ndvi * 4), "erosion_mult": 4.8, "recovery_months": 18.0, "verdict": "Desertification & Crust Erosion"},
        ]

        return {
            "ok": True,
            "pasture_id": snap["pasture_id"],
            "pasture_name": snap["name"],
            "province": snap["province"],
            "month_label": snap["month_label"],
            "soil_horizon": {
                "soil_type": snap["soil_type"],
                "soil_moisture_0_7cm_m3": round(sm0, 3),
                "soil_moisture_7_28cm_m3": round(sm28, 3),
                "wilting_point_m3": wilting_point,
                "field_capacity_m3": field_capacity,
                "available_water_pct": avail_water_pct,
                "organic_carbon_pct": organic_carbon,
                "bulk_density_g_cm3": bulk_density,
                "erosion_tonnes_ha_yr": erosion_base,
                "water_balance_mm_day": water_balance_mm_day,
            },
            "monthly_biomass": monthly_biomass,
            "grazing_regimes": regimes,
            "dominant_flora": snap["dominant_flora"],
            "dataset_status": self.status,
        }


class PastureStore:
    def __init__(self):
        self._versions: dict[str, PastureDataset] = {}
        self._history: list[str] = []
        self._soil_cache: dict[str, SoilWeatherCacheEntry] = {}
        self.active_version: str = ""

    def load_default(self) -> PastureDataset:
        raw = json.loads(BASE_DATASET_PATH.read_text(encoding="utf-8"))
        ds = PastureDataset(raw)
        self._versions[ds.version] = ds
        self.active_version = ds.version
        if not self._history:
            self._history = [ds.version]
        return ds

    @property
    def active(self) -> PastureDataset:
        if not self.active_version or self.active_version not in self._versions:
            return self.load_default()
        return self._versions[self.active_version]

    def _parse_hackathon_payload(self, filename: str, content: str, title: str | None = None) -> dict[str, Any]:
        """Parse and validate uploaded GeoJSON/CSV/AgroPulse JSON without mutating active state."""
        raw_text = (content or "").strip()
        if not raw_text:
            raise PastureError("empty_upload", "Uploaded file is empty.")

        base_raw = json.loads(json.dumps(self.active.raw))
        version_id = f"hackathon-{int(time.time())}"
        ext = (Path(filename).suffix or "").lower()
        new_pastures: list[dict[str, Any]] = []
        errors: list[str] = []
        warnings: list[str] = []
        source_kind = "csv_table"

        def _opt_float(val: Any) -> float | None:
            if val is None or str(val).strip() == "":
                return None
            return float(val)

        def _parse_water_from_props(pid: str, name: str, props: dict[str, Any]) -> list[dict[str, Any]]:
            raw_waters = props.get("waters")
            if isinstance(raw_waters, list) and raw_waters:
                out_w = []
                for wi, w in enumerate(raw_waters):
                    coords = w.get("coordinates")
                    if isinstance(coords, (list, tuple)) and len(coords) >= 2:
                        out_w.append({
                            "id": str(w.get("id") or f"w_{pid}_{wi + 1}"),
                            "pasture_id": pid,
                            "name": str(w.get("name") or f"{name} Water #{wi + 1}"),
                            "kind": str(w.get("kind") or w.get("source_type") or "water_point"),
                            "source_type": str(w.get("source_type") or w.get("kind") or "water_point"),
                            "status": str(w.get("status") or "unknown").lower(),
                            "seasonality": str(w.get("seasonality") or "unknown"),
                            "observed_date": w.get("observed_date") or w.get("last_observed"),
                            "usable_for_drinking": bool(w.get("usable_for_drinking", str(w.get("status") or "").lower() != "dry")),
                            "coordinates": [float(coords[0]), float(coords[1])],
                        })
                return out_w
            wlon = props.get("water_lon") or props.get("water_longitude")
            wlat = props.get("water_lat") or props.get("water_latitude")
            if wlon not in (None, "") and wlat not in (None, ""):
                try:
                    return [{
                        "id": f"w_{pid}_1",
                        "pasture_id": pid,
                        "name": str(props.get("water_name") or f"{name} Water Point"),
                        "kind": str(props.get("water_type") or "water_point"),
                        "source_type": str(props.get("water_type") or "water_point"),
                        "status": str(props.get("water_status") or "unknown").lower(),
                        "seasonality": str(props.get("water_seasonality") or "unknown"),
                        "observed_date": props.get("water_observed_date") or props.get("observed_date") or None,
                        "usable_for_drinking": str(props.get("water_status") or "").lower() != "dry",
                        "coordinates": [float(wlon), float(wlat)],
                    }]
                except (ValueError, TypeError):
                    warnings.append(f"{name}: invalid water_lon/water_lat values; omitted water source.")
            return []

        if ext in (".json", ".geojson") or raw_text.lstrip().startswith("{"):
            try:
                parsed = json.loads(raw_text)
            except json.JSONDecodeError as e:
                raise PastureError("invalid_json", f"Invalid JSON/GeoJSON file: {e}")

            if isinstance(parsed, dict) and isinstance(parsed.get("pastures"), list) and str(parsed.get("schema", "")).startswith("agropulse"):
                source_kind = "agropulse_json"
                parsed["version"] = version_id
                parsed["status"] = "real"
                parsed["title"] = title or parsed.get("title") or f"Upload ({filename})"
                parsed.setdefault("provenance", {
                    "source_kind": "agropulse_json",
                    "from_user": ["pastures", "ndvi_by_month", "paddocks"],
                    "computed": ["usable_forage_kg", "water_distance_km"],
                    "synthesized": [],
                    "missing": [],
                })
                return {
                    "ok": True,
                    "source_kind": source_kind,
                    "dataset_raw": parsed,
                    "errors": [],
                    "warnings": [],
                    "pastures": parsed["pastures"],
                }

            if isinstance(parsed, dict) and parsed.get("type") == "FeatureCollection":
                source_kind = "geojson_feature_collection"
                features = parsed.get("features") or []
                if not isinstance(features, list) or not features:
                    raise PastureError("empty_upload", "GeoJSON FeatureCollection has no features.")
                if len(features) > 500:
                    raise PastureError("upload_too_large", "Upload exceeds maximum of 500 GeoJSON features.")
                for idx, feat in enumerate(features, start=1):
                    props = (feat or {}).get("properties") or {}
                    geom = (feat or {}).get("geometry")
                    if not geom or geom.get("type") not in ("Polygon", "MultiPolygon"):
                        warnings.append(f"Feature {idx}: skipped unsupported geometry '{(geom or {}).get('type')}'.")
                        continue
                    try:
                        ring = geom["coordinates"][0] if geom["type"] == "Polygon" else geom["coordinates"][0][0]
                        if len(ring) < 3:
                            raise ValueError("polygon needs at least 3 vertices")
                        clon = round(sum(float(pt[0]) for pt in ring) / len(ring), 5)
                        clat = round(sum(float(pt[1]) for pt in ring) / len(ring), 5)
                        if not (-180 <= clon <= 180 and -90 <= clat <= 90):
                            raise ValueError("coordinates out of WGS84 bounds")
                    except (ValueError, TypeError, IndexError) as exc:
                        errors.append(f"Feature {idx}: invalid polygon coordinates ({exc}).")
                        continue

                    from_user: list[str] = ["geometry"]
                    if props.get("name") or props.get("region"):
                        from_user.append("name")
                    if props.get("province") or props.get("viloyat"):
                        from_user.append("province")

                    raw_curve = props.get("ndvi_by_month")
                    ndvi_curve: list[float] | None = None
                    if isinstance(raw_curve, list) and len(raw_curve) == 12:
                        try:
                            ndvi_curve = [round(max(0.02, min(0.95, float(v))), 3) for v in raw_curve]
                            from_user.append("ndvi_by_month")
                        except (ValueError, TypeError):
                            warnings.append(f"Feature {idx}: invalid ndvi_by_month array; falling back to single NDVI.")

                    raw_ndvi = _opt_float(props.get("ndvi") if props.get("ndvi") is not None else props.get("NDVI"))
                    if raw_ndvi is not None:
                        if not (-0.2 <= raw_ndvi <= 1.0):
                            errors.append(f"Feature {idx}: NDVI {raw_ndvi} is outside valid [-0.2, 1.0] range.")
                            continue
                        from_user.append("ndvi")
                    ndvi_val = raw_ndvi if raw_ndvi is not None else 0.42

                    raw_bio = _opt_float(props.get("biomass_kg_ha") if props.get("biomass_kg_ha") is not None else props.get("biomass"))
                    if raw_bio is not None and raw_bio < 0:
                        errors.append(f"Feature {idx}: biomass_kg_ha cannot be negative ({raw_bio}).")
                        continue
                    if raw_bio is not None:
                        from_user.append("biomass_kg_ha")

                    raw_area = _opt_float(props.get("area_ha") if props.get("area_ha") is not None else props.get("hectares"))
                    if raw_area is not None and raw_area <= 0:
                        errors.append(f"Feature {idx}: area_ha must be positive ({raw_area}).")
                        continue
                    if raw_area is not None:
                        from_user.append("area_ha")

                    raw_pid = str(props.get("id") or f"up_{idx}")
                    pid = re.sub(r"[^a-zA-Z0-9_-]", "_", raw_pid).strip("_")[:64] or f"up_{idx}"
                    zname = str(props.get("name") or props.get("region") or f"Pasture Zone {idx}")
                    waters = _parse_water_from_props(pid, zname, props)
                    if waters:
                        from_user.append("waters")
                    user_paddocks = props.get("paddocks") if isinstance(props.get("paddocks"), list) else None
                    if user_paddocks:
                        from_user.append("paddocks")

                    new_pastures.append(_build_uploaded_pasture(
                        pid=pid,
                        name=zname,
                        province=str(props.get("province") or props.get("viloyat") or "Uploaded Region"),
                        center=[clon, clat],
                        area_ha=raw_area if raw_area is not None else 1250.0,
                        ndvi_curve=ndvi_curve or [round(max(0.06, min(0.92, ndvi_val * (0.62 + 0.45 * math.sin((i + 1) * math.pi / 12)))), 3) for i in range(12)],
                        peak_biomass=raw_bio if raw_bio is not None else round(max(0.06, ndvi_val) * 2400, 1),
                        geometry=geom if geom["type"] == "Polygon" else {"type": "Polygon", "coordinates": geom["coordinates"][0]},
                        waters=waters,
                        source_kind=source_kind,
                        from_user=from_user,
                        has_user_curve=ndvi_curve is not None,
                        has_user_area=raw_area is not None,
                        has_user_biomass=raw_bio is not None,
                        has_user_geometry=True,
                        user_paddocks=user_paddocks,
                        elevation_m=_opt_float(props.get("elevation_m")),
                        soil_type=props.get("soil_type"),
                        dominant_flora=props.get("dominant_flora"),
                    ))
            else:
                raise PastureError("unsupported_json", "Upload must be a FeatureCollection GeoJSON or AgroPulse JSON.")
        else:
            source_kind = "csv_table"
            reader = csv.DictReader(io.StringIO(raw_text))
            if not reader.fieldnames:
                raise PastureError("invalid_csv", "CSV header row is missing.")
            for idx, row in enumerate(reader, start=1):
                if idx > 500:
                    raise PastureError("upload_too_large", "CSV upload exceeds maximum of 500 rows.")
                norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
                lon_str = norm.get("lon") or norm.get("longitude") or norm.get("x") or ""
                lat_str = norm.get("lat") or norm.get("latitude") or norm.get("y") or ""
                if not lon_str or not lat_str:
                    errors.append(f"Row {idx}: missing required 'lon' or 'lat' coordinate.")
                    continue
                try:
                    lon = float(lon_str)
                    lat = float(lat_str)
                except ValueError:
                    errors.append(f"Row {idx}: invalid numeric coordinates lon='{lon_str}', lat='{lat_str}'.")
                    continue
                if not (-180 <= lon <= 180 and -90 <= lat <= 90):
                    errors.append(f"Row {idx}: coordinates ({lon}, {lat}) outside valid WGS84 range.")
                    continue
                if not (55.0 <= lon <= 74.5 and 36.5 <= lat <= 46.5):
                    warnings.append(f"Row {idx}: coordinates ({lon}, {lat}) fall outside Uzbekistan bounding box.")

                from_user = ["coordinates"]
                if norm.get("name"):
                    from_user.append("name")
                if norm.get("province") or norm.get("viloyat"):
                    from_user.append("province")

                ndvi_curve: list[float] | None = None
                if norm.get("ndvi_by_month"):
                    try:
                        parts = [float(x.strip()) for x in norm["ndvi_by_month"].replace("|", ";").split(";") if x.strip()]
                        if len(parts) == 12:
                            ndvi_curve = [round(max(0.02, min(0.95, x)), 3) for x in parts]
                            from_user.append("ndvi_by_month")
                    except ValueError:
                        warnings.append(f"Row {idx}: could not parse 12-month ndvi_by_month; synthesizing from single NDVI.")

                try:
                    raw_ndvi = _opt_float(norm.get("ndvi"))
                except ValueError:
                    errors.append(f"Row {idx}: invalid NDVI value '{norm.get('ndvi')}'.")
                    continue
                if raw_ndvi is not None:
                    if not (-0.2 <= raw_ndvi <= 1.0):
                        errors.append(f"Row {idx}: NDVI {raw_ndvi} out of [-0.2, 1.0] range.")
                        continue
                    from_user.append("ndvi")
                ndvi_val = raw_ndvi if raw_ndvi is not None else 0.44

                try:
                    raw_bio = _opt_float(norm.get("biomass_kg_ha") or norm.get("biomass"))
                except ValueError:
                    errors.append(f"Row {idx}: invalid biomass value.")
                    continue
                if raw_bio is not None and raw_bio < 0:
                    errors.append(f"Row {idx}: biomass_kg_ha cannot be negative ({raw_bio}).")
                    continue
                if raw_bio is not None:
                    from_user.append("biomass_kg_ha")

                try:
                    raw_area = _opt_float(norm.get("area_ha") or norm.get("hectares"))
                except ValueError:
                    errors.append(f"Row {idx}: invalid area_ha value.")
                    continue
                if raw_area is not None and raw_area <= 0:
                    errors.append(f"Row {idx}: area_ha must be positive ({raw_area}).")
                    continue
                if raw_area is not None:
                    from_user.append("area_ha")

                raw_pid = norm.get("id") or f"csv_{idx}"
                pid = re.sub(r"[^a-zA-Z0-9_-]", "_", raw_pid).strip("_")[:64] or f"csv_{idx}"
                zname = norm.get("name") or f"Zone {idx}"
                waters = _parse_water_from_props(pid, zname, norm)
                if waters:
                    from_user.append("waters")

                new_pastures.append(_build_uploaded_pasture(
                    pid=pid,
                    name=zname,
                    province=norm.get("province") or norm.get("viloyat") or "Uploaded Survey CSV",
                    center=[lon, lat],
                    area_ha=raw_area if raw_area is not None else 1400.0,
                    ndvi_curve=ndvi_curve or [round(max(0.06, min(0.92, ndvi_val * (0.65 + 0.42 * math.sin((i + 1) * math.pi / 12)))), 3) for i in range(12)],
                    peak_biomass=raw_bio if raw_bio is not None else round(max(0.06, ndvi_val) * 2400, 1),
                    geometry=None,
                    waters=waters,
                    source_kind=source_kind,
                    from_user=from_user,
                    has_user_curve=ndvi_curve is not None,
                    has_user_area=raw_area is not None,
                    has_user_biomass=raw_bio is not None,
                    has_user_geometry=False,
                    user_paddocks=None,
                    elevation_m=_opt_float(norm.get("elevation_m")),
                    soil_type=norm.get("soil_type") or None,
                    dominant_flora=norm.get("dominant_flora") or None,
                ))

        water_feats = []
        for p in new_pastures:
            for w in p.get("waters", []):
                water_feats.append({
                    "type": "Feature",
                    "id": w["id"],
                    "geometry": {"type": "Point", "coordinates": w["coordinates"]},
                    "properties": {k: v for k, v in w.items() if k != "coordinates"},
                })

        prov_summary = {
            "source_kind": source_kind,
            "from_user": sorted({f for p in new_pastures for f in p["provenance"]["from_user"]}),
            "computed": sorted({f for p in new_pastures for f in p["provenance"]["computed"]}),
            "synthesized": sorted({f for p in new_pastures for f in p["provenance"]["synthesized"]}),
            "missing": sorted({f for p in new_pastures for f in p["provenance"]["missing"]}),
            "synthesized_12m_ndvi_count": sum(1 for p in new_pastures if p["provenance"].get("ndvi_curve_is_synthesized")),
            "schematic_paddock_count": sum(1 for p in new_pastures if p["provenance"].get("paddocks_are_schematic")),
            "schematic_geometry_count": sum(1 for p in new_pastures if p["provenance"].get("geometry_is_schematic")),
            "missing_water_count": sum(1 for p in new_pastures if p["provenance"].get("water_is_missing")),
        }

        base_raw["version"] = version_id
        base_raw["status"] = "real"
        base_raw["title"] = title or f"Uploaded Survey: {filename}"
        base_raw["disclosure"] = (
            f"Active dataset loaded from '{filename}' ({len(new_pastures)} pasture zones; "
            f"source={source_kind}, synthesized_ndvi={prov_summary['synthesized_12m_ndvi_count']}, "
            f"missing_water={prov_summary['missing_water_count']})."
        )
        base_raw["provenance"] = prov_summary
        base_raw["pastures"] = new_pastures
        base_raw["water_sources_geojson"] = {"type": "FeatureCollection", "features": water_feats}
        return {
            "ok": bool(new_pastures) and len(errors) == 0,
            "source_kind": source_kind,
            "dataset_raw": base_raw,
            "errors": errors,
            "warnings": warnings,
            "pastures": new_pastures,
            "provenance_summary": prov_summary,
        }

    def preview_hackathon_file(self, filename: str, content: str, title: str | None = None) -> dict[str, Any]:
        """Validate and summarize an uploaded GeoJSON/CSV dataset before activation."""
        parsed = self._parse_hackathon_payload(filename, content, title)
        pastures = parsed["pastures"]
        preview_rows = [
            {
                "id": p["id"],
                "name": p["name"],
                "province": p["province"],
                "center": p["center"],
                "area_ha": p["area_ha"],
                "ndvi_peak": max(p.get("ndvi_by_month") or [0.0]),
                "peak_biomass_kg_ha": p.get("peak_biomass_kg_ha", 0.0),
                "paddock_count": len(p.get("paddocks") or []),
                "water_count": len(p.get("waters") or []),
                "provenance": p.get("provenance"),
            }
            for p in pastures[:25]
        ]
        return {
            "ok": parsed["ok"],
            "valid": parsed["ok"],
            "filename": filename,
            "title": parsed["dataset_raw"].get("title"),
            "source_kind": parsed["source_kind"],
            "pasture_count": len(pastures),
            "errors": parsed["errors"],
            "warnings": parsed["warnings"],
            "provenance_summary": parsed.get("provenance_summary") or parsed["dataset_raw"].get("provenance"),
            "preview_pastures": preview_rows,
        }

    def ingest_hackathon_file(self, filename: str, content: str, title: str | None = None) -> PastureDataset:
        """Convert validated GeoJSON or CSV pasture data into an active AgroPulse dataset."""
        parsed = self._parse_hackathon_payload(filename, content, title)
        if parsed["errors"]:
            raise PastureError("validation_failed", "; ".join(parsed["errors"][:5]))
        if not parsed["pastures"]:
            raise PastureError("empty_upload", "No valid polygon features or coordinate rows found in the uploaded file.")
        ds = PastureDataset(parsed["dataset_raw"])
        self._activate(ds)
        return ds

    def _activate(self, ds: PastureDataset) -> None:
        self._versions[ds.version] = ds
        self.active_version = ds.version
        if ds.version not in self._history:
            self._history.append(ds.version)

    def reset_default(self) -> PastureDataset:
        default_v = self._history[0] if self._history else ""
        if default_v and default_v in self._versions:
            self.active_version = default_v
            return self._versions[default_v]
        return self.load_default()

    async def get_live_soil_weather(self, pasture_id: str) -> dict[str, Any]:
        p = self.active.resolve_pasture(pasture_id)
        lon, lat = p["center"]
        cache_key = f"{round(lon, 2)},{round(lat, 2)}"
        now = time.monotonic()
        cached = self._soil_cache.get(cache_key)
        if cached and (now - cached.fetched_at) < SOIL_CACHE_TTL_S:
            return {**cached.payload, "pasture_id": p["id"], "pasture_name": p["name"], "cached": True}

        url = "https://api.open-meteo.com/v1/forecast"
        params = {
            "latitude": lat,
            "longitude": lon,
            "daily": "et0_fao_evapotranspiration,precipitation_sum,temperature_2m_max",
            "hourly": "soil_moisture_0_to_7cm,soil_moisture_7_to_28cm",
            "past_days": 5,
            "forecast_days": 5,
            "timezone": "auto",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.get(url, params=params)
                r.raise_for_status()
                raw = r.json()
        except Exception as e:
            return {
                "ok": False,
                "live": False,
                "pasture_id": p["id"],
                "pasture_name": p["name"],
                "error": f"Open-Meteo unavailable: {type(e).__name__}",
                "drought_status": "Live telemetry unreachable",
                "series": [],
            }

        hourly = raw.get("hourly") or {}
        daily = raw.get("daily") or {}
        sm0_vals = [v for v in (hourly.get("soil_moisture_0_to_7cm") or []) if v is not None]
        sm28_vals = [v for v in (hourly.get("soil_moisture_7_to_28cm") or []) if v is not None]
        latest_sm0 = round(float(sm0_vals[min(len(sm0_vals) - 1, 120)]), 3) if sm0_vals else None
        latest_sm28 = round(float(sm28_vals[min(len(sm28_vals) - 1, 120)]), 3) if sm28_vals else None

        dates = daily.get("time") or []
        et0s = daily.get("et0_fao_evapotranspiration") or []
        precips = daily.get("precipitation_sum") or []
        tmaxs = daily.get("temperature_2m_max") or []

        series = []
        for i, d in enumerate(dates):
            series.append({
                "date": d,
                "et0_mm": et0s[i] if i < len(et0s) else None,
                "precip_mm": precips[i] if i < len(precips) else None,
                "temp_max_c": tmaxs[i] if i < len(tmaxs) else None,
            })

        total_precip_5d = round(sum(x for x in precips[-5:] if x is not None), 1) if precips else 0.0
        mean_et0 = round(sum(x for x in et0s[-5:] if x is not None) / max(1, len(et0s[-5:])), 2) if et0s else 0.0
        if latest_sm0 is not None:
            if latest_sm0 < 0.14 and mean_et0 > 4.5:
                drought_status = "High Aridity / Moisture Deficit"
            elif latest_sm0 < 0.24:
                drought_status = "Moderate Dryness"
            else:
                drought_status = "Adequate Topsoil Moisture"
        else:
            drought_status = "Telemetry Partial"

        payload = {
            "ok": True,
            "live": True,
            "source": "Open-Meteo Real-Time Forecast API",
            "pasture_id": p["id"],
            "pasture_name": p["name"],
            "coordinates": [lon, lat],
            "soil_moisture_0_7cm_m3": latest_sm0,
            "soil_moisture_7_28cm_m3": latest_sm28,
            "mean_et0_mm_day": mean_et0,
            "forecast_precip_5d_mm": total_precip_5d,
            "drought_status": drought_status,
            "series": series,
            "cached": False,
        }
        self._soil_cache[cache_key] = SoilWeatherCacheEntry(now, payload)
        return payload


def _build_uploaded_pasture(
    pid: str,
    name: str,
    province: str,
    center: list[float],
    area_ha: float,
    ndvi_curve: list[float],
    peak_biomass: float,
    geometry: dict[str, Any] | None,
    waters: list[dict[str, Any]] | None = None,
    source_kind: str = "uploaded_dataset",
    from_user: list[str] | None = None,
    has_user_curve: bool = False,
    has_user_area: bool = True,
    has_user_biomass: bool = True,
    has_user_geometry: bool = True,
    user_paddocks: list[dict[str, Any]] | None = None,
    elevation_m: float | None = None,
    soil_type: str | None = None,
    dominant_flora: str | None = None,
) -> dict[str, Any]:
    lon, lat = center
    rx, ry = 0.045, 0.034
    schematic_geom = geometry is None
    if geometry is None:
        pts = [[round(lon + rx * math.cos(2 * math.pi * i / 10), 5),
                round(lat + ry * math.sin(2 * math.pi * i / 10), 5)] for i in range(10)]
        pts.append(pts[0])
        geometry = {"type": "Polygon", "coordinates": [pts]}

    has_user_paddocks = bool(user_paddocks)
    if has_user_paddocks and user_paddocks:
        paddocks = user_paddocks
        rotation_order = [str(pd.get("code") or f"P{idx + 1}") for idx, pd in enumerate(paddocks)]
    else:
        paddocks = []
        offsets = [(-0.36, 0.22), (0.34, 0.22), (0.0, -0.32)]
        for i, code in enumerate(["A", "B", "C"]):
            plon = round(lon + offsets[i][0] * rx, 5)
            plat = round(lat + offsets[i][1] * ry, 5)
            sub_pts = [[round(plon + rx * 0.42 * math.cos(2 * math.pi * k / 8), 5),
                        round(plat + ry * 0.42 * math.sin(2 * math.pi * k / 8), 5)] for k in range(8)]
            sub_pts.append(sub_pts[0])
            factor = [1.06, 0.96, 0.90][i]
            p_ndvi = [round(min(0.92, v * factor), 3) for v in ndvi_curve]
            max_p = max(p_ndvi) or 0.1
            p_bio = [round(peak_biomass * factor * (nv / max_p), 1) for nv in p_ndvi]
            paddocks.append({
                "id": f"{pid}_{code}",
                "code": code,
                "name": f"Paddock {code} (schematic)",
                "center": [plon, plat],
                "area_ha": round(area_ha / 3.0, 1),
                "ndvi_by_month": p_ndvi,
                "biomass_kg_ha_by_month": p_bio,
                "rest_recommended_days": 40 + i * 5,
                "condition_tag": "Schematic Subdivision",
                "is_schematic": True,
                "geometry": {"type": "Polygon", "coordinates": [sub_pts]},
            })
        rotation_order = ["A", "B", "C"]

    water_list = list(waters or [])
    computed = ["centroid" if has_user_geometry else "center_coordinates"]
    if not has_user_biomass:
        computed.append("biomass_from_ndvi_estimate")
    if water_list:
        computed.append("water_distance_km")

    synthesized: list[str] = []
    if not has_user_curve:
        synthesized.append("12_month_ndvi_curve_from_single_value")
    if not has_user_paddocks:
        synthesized.append("3_schematic_paddocks")
    if schematic_geom or not has_user_geometry:
        synthesized.append("schematic_boundary_polygon")
    if not has_user_area:
        synthesized.append("default_area_ha")

    missing: list[str] = []
    if not water_list:
        missing.append("water_sources")
    if elevation_m is None:
        missing.append("elevation_m")
    if not soil_type:
        missing.append("soil_type")
    if not dominant_flora:
        missing.append("dominant_flora")

    return {
        "id": pid,
        "name": name,
        "province": province,
        "biome": "Uploaded Survey Zone",
        "center": center,
        "zoom": 11.4,
        "elevation_m": int(round(elevation_m)) if elevation_m is not None else 620,
        "slope_deg": 5.0,
        "soil_type": soil_type or "Unspecified (Survey Default)",
        "dominant_flora": dominant_flora or "Unspecified Rangeland Flora",
        "primary_livestock": "Sheep, Goat & Cattle",
        "area_ha": round(area_ha, 1),
        "ndvi_by_month": ndvi_curve,
        "peak_biomass_kg_ha": round(peak_biomass, 1),
        "degradation_pressure": max(15, min(85, int(round((1.0 - ndvi_curve[4]) * 90)))),
        "panorama": "/panoramas/nuratau_steppe_360.jpg",
        "panorama_is_representative": True,
        "rotation_order": rotation_order,
        "rotation_route": [pd["center"] for pd in paddocks],
        "waters": water_list,
        "paddocks": paddocks,
        "geometry": geometry,
        "provenance": {
            "source_kind": source_kind,
            "from_user": list(from_user or []),
            "computed": computed,
            "synthesized": synthesized,
            "missing": missing,
            "paddocks_are_schematic": not has_user_paddocks,
            "ndvi_curve_is_synthesized": not has_user_curve,
            "geometry_is_schematic": schematic_geom or not has_user_geometry,
            "water_is_missing": len(water_list) == 0,
        },
    }


store = PastureStore()


def init_store() -> PastureDataset:
    return store.load_default()
