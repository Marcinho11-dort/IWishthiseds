"""100% Free Scientific & Open-Data API Connectors for AgroPulse Uzbekistan.

All connectors in this module use strictly zero-cost, open-access public endpoints
(plus optional free, no-credit-card Pl@ntNet API key at 500 req/day):
  1. Central Bank of Uzbekistan (cbu.uz) — Live official UZS/USD/EUR/RUB FX rates
  2. ISRIC SoilGrids v2.0 (rest.isric.org) — 250m global measured soil pH, SOC, N, texture
  3. Open-Meteo / Copernicus GloFAS Flood API — 5km basin river discharge & drought/flood anomaly
  4. GBIF Biodiversity API (api.gbif.org) — Geotagged field plant occurrences & toxic-flora watch
  5. Pl@ntNet Identify API (my-api.plantnet.org, optional free key) — Botanical species ID
"""
from __future__ import annotations

import base64
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from .config import cfg
from .pasture import store

CACHE_DIR = cfg.STORAGE / "open_science_cache"

CBU_FX_URL = "https://cbu.uz/uz/arkhiv-kursov-valyut/json/"
SOILGRIDS_URL = "https://rest.isric.org/soilgrids/v2.0/properties/query"
GLOFAS_FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood"
GBIF_SEARCH_URL = "https://api.gbif.org/v1/occurrence/search"
PLANTNET_IDENTIFY_URL = "https://my-api.plantnet.org/v2/identify/all"

FX_TTL_S = 21600      # 6 hours
FLOOD_TTL_S = 21600   # 6 hours
SOIL_TTL_S = 604800   # 7 days
GBIF_TTL_S = 604800   # 7 days

_TOXIC_GENERA_NOTES: dict[str, str] = {
    "peganum": "Peganum harmala (Isiriq / Harmal) — unpalatable alkaloid indicator of overgrazing",
    "euphorbia": "Euphorbia spp. (Sutlama / Spurge) — milky latex irritant for sheep & goats",
    "aconitum": "Aconitum spp. (Parpi) — toxic subalpine alkaloid; keep flocks clear",
    "halogeton": "Halogeton spp. — high oxalate halophyte; kidney risk if grazed hungry without water",
    "anabasis": "Anabasis spp. (Itsigek) — alkaloid desert shrub; avoid dense monospecific stands",
    "zygophyllum": "Zygophyllum spp. (Tuyatovon) — bitter drought indicator; low palatability",
    "senecio": "Senecio spp. (Qorabosh) — pyrrolizidine alkaloid hazard in wet valleys",
    "consolida": "Consolida spp. (Larkspur) — potentially toxic spring ephemeral in excess",
}


def _read_cache(name: str, ttl_s: float) -> dict[str, Any] | None:
    p = CACHE_DIR / f"{name}.json"
    if not p.exists():
        return None
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
        if time.time() - float(raw.get("fetched_epoch") or 0) <= ttl_s:
            return raw
    except Exception:
        pass
    return None


def _write_cache(name: str, payload: dict[str, Any]) -> None:
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        p = CACHE_DIR / f"{name}.json"
        p.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


def _is_toxic_watch(sci_name: str) -> str | None:
    low = (sci_name or "").strip().lower()
    if not low:
        return None
    genus = low.split()[0]
    return _TOXIC_GENERA_NOTES.get(genus)


def _usda_texture_class(clay: float, sand: float, silt: float) -> str:
    if sand >= 70 and clay < 15:
        return "Sandy Loam / Arenosol"
    if clay >= 35:
        return "Clay Loam / Heavy Clay"
    if silt >= 50 and clay < 27:
        return "Silt Loam (Sierozem Loess)"
    if sand >= 52:
        return "Sandy Loam"
    return "Balanced Loam"


def _regional_soil_baseline(p: dict[str, Any]) -> dict[str, float]:
    """Pedological baseline by Uzbekistan biome/soil class when SoilGrids returns null/timeout."""
    soil_lbl = str(p.get("soil_type") or "").lower()
    biome_lbl = str(p.get("biome") or "").lower()
    elev = float(p.get("elevation_m") or 400)
    if "gypsum" in soil_lbl or "solonchak" in soil_lbl or "plateau" in biome_lbl:
        return {"ph": 8.1, "soc_g_kg": 6.4, "nitrogen_g_kg": 0.68, "clay_pct": 18.0, "sand_pct": 54.0, "silt_pct": 28.0}
    if "sandy" in soil_lbl or "arenosol" in soil_lbl or "desert" in biome_lbl:
        return {"ph": 7.9, "soc_g_kg": 4.8, "nitrogen_g_kg": 0.52, "clay_pct": 9.0, "sand_pct": 74.0, "silt_pct": 17.0}
    if "mountain" in biome_lbl or "alpine" in biome_lbl or elev >= 1400:
        return {"ph": 6.9, "soc_g_kg": 24.5, "nitrogen_g_kg": 2.15, "clay_pct": 25.0, "sand_pct": 33.0, "silt_pct": 42.0}
    if "alluvial" in soil_lbl or "tugai" in biome_lbl or "fluvisol" in soil_lbl:
        return {"ph": 7.7, "soc_g_kg": 13.8, "nitrogen_g_kg": 1.24, "clay_pct": 24.0, "sand_pct": 32.0, "silt_pct": 44.0}
    return {"ph": 7.6, "soc_g_kg": 12.2, "nitrogen_g_kg": 1.12, "clay_pct": 21.0, "sand_pct": 38.0, "silt_pct": 41.0}


async def fetch_cbu_exchange_rates(
    force: bool = False,
    *,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Fetch official daily Central Bank of Uzbekistan exchange rates (0-key, free public JSON)."""
    if not force:
        cached = _read_cache("cbu_fx", FX_TTL_S)
        if cached:
            return {**cached, "cached": True}

    own = client is None
    hc = client or httpx.AsyncClient(timeout=8.0)
    try:
        r = await hc.get(CBU_FX_URL)
        if r.status_code == 200:
            rows = r.json() if isinstance(r.json(), list) else []
            wanted: dict[str, dict[str, Any]] = {}
            rate_date = ""
            for item in rows:
                ccy = str(item.get("Ccy") or "").upper()
                if ccy in ("USD", "EUR", "RUB", "KZT"):
                    try:
                        rate_val = round(float(str(item.get("Rate") or "0").replace(",", ".")), 2)
                        diff_val = round(float(str(item.get("Diff") or "0").replace(",", ".")), 2)
                    except ValueError:
                        continue
                    rate_date = str(item.get("Date") or rate_date)
                    wanted[ccy] = {
                        "code": ccy,
                        "rate_uzs": rate_val,
                        "diff": diff_val,
                        "date": str(item.get("Date") or ""),
                        "name_uz": str(item.get("CcyNm_UZ") or ccy),
                        "name_en": str(item.get("CcyNm_EN") or ccy),
                        "name_ru": str(item.get("CcyNm_RU") or ccy),
                    }
            if "USD" in wanted:
                out = {
                    "ok": True,
                    "live": True,
                    "cached": False,
                    "source": "Central Bank of Uzbekistan (cbu.uz)",
                    "rate_date": rate_date,
                    "usd_uzs": wanted["USD"]["rate_uzs"],
                    "eur_uzs": wanted.get("EUR", {}).get("rate_uzs", 13650.0),
                    "rub_uzs": wanted.get("RUB", {}).get("rate_uzs", 130.0),
                    "rates": wanted,
                    "fetched_epoch": round(time.time(), 1),
                    "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                }
                _write_cache("cbu_fx", out)
                return out
    except Exception:
        pass
    finally:
        if own:
            await hc.aclose()

    return {
        "ok": True,
        "live": False,
        "cached": False,
        "source": "Reference Fallback (cbu.uz unreachable)",
        "rate_date": datetime.now(timezone.utc).strftime("%d.%m.%Y"),
        "usd_uzs": 12850.0,
        "eur_uzs": 13650.0,
        "rub_uzs": 130.0,
        "rates": {
            "USD": {"code": "USD", "rate_uzs": 12850.0, "diff": 0.0, "date": "", "name_en": "US Dollar"},
            "EUR": {"code": "EUR", "rate_uzs": 13650.0, "diff": 0.0, "date": "", "name_en": "Euro"},
            "RUB": {"code": "RUB", "rate_uzs": 130.0, "diff": 0.0, "date": "", "name_en": "Russian Ruble"},
        },
        "fetched_epoch": round(time.time(), 1),
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


async def fetch_soilgrids_profile(
    pasture_id: str,
    force: bool = False,
    *,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Fetch 250m measured ISRIC SoilGrids v2.0 top-horizon soil properties (0-15 cm)."""
    p = store.active.resolve_pasture(pasture_id)
    pid = p["id"]
    cache_key = f"soilgrids_{pid}"
    if not force:
        cached = _read_cache(cache_key, SOIL_TTL_S)
        if cached:
            return {**cached, "cached": True}

    lon, lat = float(p["center"][0]), float(p["center"][1])
    base = _regional_soil_baseline(p)
    live_parsed: dict[str, float] = {}

    own = client is None
    hc = client or httpx.AsyncClient(timeout=12.0)
    try:
        r = await hc.get(
            SOILGRIDS_URL,
            params=[
                ("lon", f"{lon:.4f}"),
                ("lat", f"{lat:.4f}"),
                ("property", "phh2o"),
                ("property", "soc"),
                ("property", "nitrogen"),
                ("property", "clay"),
                ("property", "sand"),
                ("property", "silt"),
                ("depth", "0-5cm"),
                ("depth", "5-15cm"),
                ("value", "mean"),
            ],
        )
        if r.status_code == 200:
            layers = ((r.json().get("properties") or {}).get("layers")) or []
            for layer in layers:
                name = str(layer.get("name") or "").lower()
                dfac = float((layer.get("unit_measure") or {}).get("d_factor") or 10.0)
                vals = []
                for dep in layer.get("depths") or []:
                    mv = (dep.get("values") or {}).get("mean")
                    if isinstance(mv, (int, float)):
                        vals.append(float(mv) / max(1.0, dfac))
                if vals:
                    live_parsed[name] = round(sum(vals) / len(vals), 2)
    except Exception:
        pass
    finally:
        if own:
            await hc.aclose()

    is_live = len(live_parsed) >= 3
    ph = round(live_parsed.get("phh2o", base["ph"]), 2)
    soc_g_kg = round(live_parsed.get("soc", base["soc_g_kg"]), 2)
    nitrogen_g_kg = round(live_parsed.get("nitrogen", base["nitrogen_g_kg"]), 2)
    clay = round(live_parsed.get("clay", base["clay_pct"]), 1)
    sand = round(live_parsed.get("sand", base["sand_pct"]), 1)
    silt = round(live_parsed.get("silt", base["silt_pct"]), 1)

    total_tex = clay + sand + silt
    if total_tex > 0:
        clay = round(clay * 100.0 / total_tex, 1)
        sand = round(sand * 100.0 / total_tex, 1)
        silt = round(max(0.0, 100.0 - clay - sand), 1)

    alkalinity_flag = "alkaline" if ph >= 7.9 else ("neutral" if ph >= 6.6 else "acidic")
    # Estimated carbon pool in top 15cm assuming ~1.35 g/cm3 bulk density -> factor ~2.025 tC/ha per g/kg
    topsoil_carbon_t_ha = round(soc_g_kg * 2.025, 1)

    out = {
        "ok": True,
        "live": is_live,
        "cached": False,
        "source": "ISRIC SoilGrids v2.0 (250m measured raster)" if is_live else f"Regional Pedology Fallback ({p.get('soil_type', 'Uzbekistan soil')})",
        "pasture_id": pid,
        "pasture_name": p["name"],
        "lon": round(lon, 4),
        "lat": round(lat, 4),
        "depth_cm": "0-15 cm",
        "soil_ph": ph,
        "alkalinity_status": alkalinity_flag,
        "soc_g_kg": soc_g_kg,
        "topsoil_carbon_t_ha": topsoil_carbon_t_ha,
        "nitrogen_g_kg": nitrogen_g_kg,
        "clay_pct": clay,
        "sand_pct": sand,
        "silt_pct": silt,
        "texture_class": _usda_texture_class(clay, sand, silt),
        "fetched_epoch": round(time.time(), 1),
    }
    _write_cache(cache_key, out)
    return out


async def fetch_river_discharge(
    pasture_id: str,
    force: bool = False,
    *,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Fetch 5km Copernicus GloFAS river discharge & anomaly via Open-Meteo Flood API (0-key)."""
    p = store.active.resolve_pasture(pasture_id)
    pid = p["id"]
    cache_key = f"glofas_{pid}"
    if not force:
        cached = _read_cache(cache_key, FLOOD_TTL_S)
        if cached:
            return {**cached, "cached": True}

    lon, lat = float(p["center"][0]), float(p["center"][1])
    own = client is None
    hc = client or httpx.AsyncClient(timeout=8.0)
    daily_series: list[dict[str, Any]] = []
    is_live = False

    try:
        r = await hc.get(
            GLOFAS_FLOOD_URL,
            params={
                "latitude": f"{lat:.4f}",
                "longitude": f"{lon:.4f}",
                "daily": "river_discharge,river_discharge_mean,river_discharge_max",
                "forecast_days": 10,
            },
        )
        if r.status_code == 200:
            daily = r.json().get("daily") or {}
            dates = daily.get("time") or []
            dis = daily.get("river_discharge") or []
            means = daily.get("river_discharge_mean") or []
            maxes = daily.get("river_discharge_max") or []
            for idx, d_str in enumerate(dates[:10]):
                dv = dis[idx] if idx < len(dis) and isinstance(dis[idx], (int, float)) else 0.0
                mv = means[idx] if idx < len(means) and isinstance(means[idx], (int, float)) else dv
                xv = maxes[idx] if idx < len(maxes) and isinstance(maxes[idx], (int, float)) else dv
                daily_series.append({
                    "date": str(d_str),
                    "discharge_m3s": round(float(dv), 3),
                    "mean_m3s": round(float(mv), 3),
                    "max_m3s": round(float(xv), 3),
                })
            is_live = len(daily_series) > 0
    except Exception:
        pass
    finally:
        if own:
            await hc.aclose()

    if not daily_series:
        today = datetime.now(timezone.utc)
        daily_series = [
            {
                "date": today.strftime("%Y-%m-%d"),
                "discharge_m3s": 1.2,
                "mean_m3s": 1.5,
                "max_m3s": 1.9,
            }
        ]

    cur = daily_series[0]["discharge_m3s"]
    mean_v = daily_series[0]["mean_m3s"]
    peak_v = max(item["discharge_m3s"] for item in daily_series)
    if mean_v >= 0.1:
        anomaly_pct = round(((cur - mean_v) / mean_v) * 100.0, 1)
    else:
        anomaly_pct = 0.0

    if max(cur, peak_v) < 0.15:
        status = "arid_basin"
    elif anomaly_pct >= 45.0 or (peak_v > max(1.0, mean_v * 1.6)):
        status = "flood_watch"
    elif anomaly_pct >= 15.0:
        status = "elevated"
    elif anomaly_pct <= -30.0:
        status = "low_flow"
    else:
        status = "normal"

    out = {
        "ok": True,
        "live": is_live,
        "cached": False,
        "source": "Copernicus GloFAS via Open-Meteo Flood API" if is_live else "Hydrological Basin Fallback",
        "pasture_id": pid,
        "pasture_name": p["name"],
        "lon": round(lon, 4),
        "lat": round(lat, 4),
        "current_m3s": round(cur, 2),
        "mean_m3s": round(mean_v, 2),
        "peak_10d_m3s": round(peak_v, 2),
        "anomaly_pct": anomaly_pct,
        "status": status,
        "daily_series": daily_series,
        "fetched_epoch": round(time.time(), 1),
    }
    _write_cache(cache_key, out)
    return out


async def fetch_gbif_flora(
    pasture_id: str,
    force: bool = False,
    *,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Fetch verified Plantae biodiversity records around a pasture zone from GBIF (0-key)."""
    p = store.active.resolve_pasture(pasture_id)
    pid = p["id"]
    cache_key = f"gbif_{pid}"
    if not force:
        cached = _read_cache(cache_key, GBIF_TTL_S)
        if cached:
            return {**cached, "cached": True}

    lon, lat = float(p["center"][0]), float(p["center"][1])
    lat_range = f"{max(-85.0, lat - 0.55):.3f},{min(85.0, lat + 0.55):.3f}"
    lon_range = f"{max(-175.0, lon - 0.55):.3f},{min(175.0, lon + 0.55):.3f}"

    own = client is None
    hc = client or httpx.AsyncClient(timeout=10.0)
    species_map: dict[str, dict[str, Any]] = {}
    total_records = 0
    is_live = False

    try:
        r = await hc.get(
            GBIF_SEARCH_URL,
            params={
                "decimalLatitude": lat_range,
                "decimalLongitude": lon_range,
                "kingdomKey": 6,
                "hasCoordinate": "true",
                "limit": 30,
            },
        )
        if r.status_code == 200:
            data = r.json()
            total_records = int(data.get("count") or 0)
            for occ in data.get("results") or []:
                sci = str(occ.get("species") or occ.get("scientificName") or "").strip()
                if not sci or sci.lower() == "plantae":
                    continue
                toxic_note = _is_toxic_watch(sci)
                if sci not in species_map:
                    species_map[sci] = {
                        "scientific_name": sci,
                        "family": str(occ.get("family") or "Plantae"),
                        "year": occ.get("year"),
                        "lat": occ.get("decimalLatitude"),
                        "lon": occ.get("decimalLongitude"),
                        "occurrences": 1,
                        "toxic_watch": bool(toxic_note),
                        "toxic_note": toxic_note or "",
                    }
                else:
                    species_map[sci]["occurrences"] += 1
            is_live = True
    except Exception:
        pass
    finally:
        if own:
            await hc.aclose()

    species_list = sorted(species_map.values(), key=lambda x: (-int(x["toxic_watch"]), -int(x["occurrences"])))[:8]

    if not species_list:
        for dom in list(p.get("dominant_flora") or [])[:4]:
            toxic_note = _is_toxic_watch(str(dom))
            species_list.append({
                "scientific_name": str(dom),
                "family": "Regional Flora",
                "year": None,
                "lat": lat,
                "lon": lon,
                "occurrences": 1,
                "toxic_watch": bool(toxic_note),
                "toxic_note": toxic_note or "",
            })

    toxic_alerts = [s["toxic_note"] for s in species_list if s.get("toxic_watch") and s.get("toxic_note")]

    out = {
        "ok": True,
        "live": is_live,
        "cached": False,
        "source": "GBIF Global Biodiversity Network (api.gbif.org)" if is_live else "Zone Flora Reference",
        "pasture_id": pid,
        "pasture_name": p["name"],
        "bbox_radius_deg": 0.55,
        "total_gbif_records": total_records,
        "species_count": len(species_list),
        "species": species_list,
        "toxic_watch_alerts": toxic_alerts,
        "fetched_epoch": round(time.time(), 1),
    }
    _write_cache(cache_key, out)
    return out


async def identify_plantnet_species(
    image_b64: str,
    mime_type: str = "image/jpeg",
    *,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Optional free Pl@ntNet botanical species identification (500 req/day free, no credit card)."""
    api_key = (cfg.PLANTNET_API_KEY or "").strip()
    if not api_key:
        return {
            "configured": False,
            "used": False,
            "provider": "Pl@ntNet Free API (500 req/day)",
            "matches": [],
            "reason": "optional_key_not_set",
        }

    clean_b64 = (image_b64 or "").strip()
    if clean_b64.startswith("data:") and "," in clean_b64:
        clean_b64 = clean_b64.split(",", 1)[1]
    if len(clean_b64) < 64:
        return {
            "configured": True,
            "used": False,
            "provider": "Pl@ntNet Free API (500 req/day)",
            "matches": [],
            "reason": "image_too_small",
        }

    try:
        img_bytes = base64.b64decode(clean_b64, validate=False)
    except Exception:
        return {
            "configured": True,
            "used": False,
            "provider": "Pl@ntNet Free API (500 req/day)",
            "matches": [],
            "reason": "invalid_base64",
        }

    ext = "png" if "png" in (mime_type or "").lower() else "jpg"
    own = client is None
    hc = client or httpx.AsyncClient(timeout=12.0)
    try:
        r = await hc.post(
            PLANTNET_IDENTIFY_URL,
            params={"api-key": api_key, "lang": "en", "nb-results": 4},
            files=[("images", (f"quadrat.{ext}", img_bytes, mime_type or "image/jpeg"))],
            data={"organs": "auto"},
        )
        if r.status_code == 200:
            data = r.json()
            matches: list[dict[str, Any]] = []
            for row in (data.get("results") or [])[:4]:
                sp = row.get("species") or {}
                sci = str(sp.get("scientificNameWithoutAuthor") or sp.get("scientificName") or "").strip()
                if not sci:
                    continue
                toxic_note = _is_toxic_watch(sci)
                matches.append({
                    "scientific_name": sci,
                    "common_names": list(sp.get("commonNames") or [])[:3],
                    "family": str(((sp.get("family") or {}).get("scientificNameWithoutAuthor")) or ""),
                    "score_pct": round(float(row.get("score") or 0.0) * 100.0, 1),
                    "toxic_watch": bool(toxic_note),
                    "toxic_note": toxic_note or "",
                })
            return {
                "configured": True,
                "used": True,
                "provider": "Pl@ntNet Free API (500 req/day)",
                "remaining_quota": data.get("remainingIdentificationRequests"),
                "matches": matches,
            }
        return {
            "configured": True,
            "used": False,
            "provider": "Pl@ntNet Free API (500 req/day)",
            "matches": [],
            "reason": f"http_{r.status_code}",
        }
    except Exception:
        return {
            "configured": True,
            "used": False,
            "provider": "Pl@ntNet Free API (500 req/day)",
            "matches": [],
            "reason": "request_failed",
        }
    finally:
        if own:
            await hc.aclose()


def get_free_apis_catalog() -> dict[str, Any]:
    """Return inventory of 100% FREE APIs powering AgroPulse Uzbekistan (zero paid services)."""
    zero_key_apis = [
        {
            "id": "open_meteo_weather",
            "name": "Open-Meteo Weather, ET0 & Soil Moisture",
            "cost": "100% Free (No key)",
            "limit": "Unlimited non-commercial",
            "active": True,
            "used_in": "3D Map, Conditions, Grazing Planner",
        },
        {
            "id": "open_meteo_glofas",
            "name": "Copernicus GloFAS River Discharge (Open-Meteo Flood)",
            "cost": "100% Free (No key)",
            "limit": "Unlimited",
            "active": True,
            "used_in": "Grazing Planner (Basin Flow & Flood Watch)",
        },
        {
            "id": "open_meteo_air_dust",
            "name": "Open-Meteo / CAMS Dust & Air Quality",
            "cost": "100% Free (No key)",
            "limit": "Unlimited",
            "active": True,
            "used_in": "Compare & Map Dust Risk + Thermal Comfort",
        },
        {
            "id": "nasa_power",
            "name": "NASA POWER Solar & 30-Year Climatology",
            "cost": "100% Free (No key)",
            "limit": "Unlimited public research API",
            "active": True,
            "used_in": "Carbon VCU, Vision AI, Agro-Physics",
        },
        {
            "id": "isric_soilgrids",
            "name": "ISRIC SoilGrids v2.0 (250m Measured Soil)",
            "cost": "100% Free (No key)",
            "limit": "CC-BY 4.0 Open Data",
            "active": True,
            "used_in": "3D Science Lab (pH, SOC, N, Clay/Sand)",
        },
        {
            "id": "gbif_flora",
            "name": "GBIF Global Biodiversity Occurrence API",
            "cost": "100% Free (No key)",
            "limit": "Open API",
            "active": True,
            "used_in": "3D Science Lab (Geotagged Flora & Toxic Watch)",
        },
        {
            "id": "cbu_fx",
            "name": "Central Bank of Uzbekistan Official FX (cbu.uz)",
            "cost": "100% Free (No key)",
            "limit": "Official public feed",
            "active": True,
            "used_in": "Settings & Carbon Revenue Converter (UZS/USD)",
        },
        {
            "id": "esa_stac",
            "name": "ESA Sentinel-2 L2A STAC (Earth Search)",
            "cost": "100% Free (No key)",
            "limit": "Open AWS Earth Search",
            "active": True,
            "used_in": "Admin Sentinel-2 Sync & 3D Map",
        },
        {
            "id": "edge_tts",
            "name": "Microsoft Edge Neural TTS (UZ/RU/EN)",
            "cost": "100% Free (No key)",
            "limit": "Unlimited",
            "active": True,
            "used_in": "NURA Tour & Q&A Voice",
        },
    ]

    cdse_ok = bool(cfg.COPERNICUS_CLIENT_ID and cfg.COPERNICUS_CLIENT_SECRET)
    plantnet_ok = bool(cfg.PLANTNET_API_KEY)
    firms_ok = bool(cfg.NASA_FIRMS_MAP_KEY)
    gemini_ok = bool(cfg.GEMINI_API_KEY)

    free_key_apis = [
        {
            "id": "copernicus_cdse",
            "name": "Copernicus Data Space (CDSE Sentinel-2 NDVI/NDWI/NDMI)",
            "cost": "100% Free (No credit card)",
            "quota": "Up to 30,000 Processing Units / month free",
            "env_keys": ["COPERNICUS_CLIENT_ID", "COPERNICUS_CLIENT_SECRET"],
            "configured": cdse_ok,
            "signup_url": "https://dataspace.copernicus.eu/",
        },
        {
            "id": "plantnet",
            "name": "Pl@ntNet Botanical Identify API",
            "cost": "100% Free tier (No credit card)",
            "quota": "500 identifications / day free",
            "env_keys": ["PLANTNET_API_KEY"],
            "configured": plantnet_ok,
            "signup_url": "https://my.plantnet.org/",
        },
        {
            "id": "nasa_firms",
            "name": "NASA FIRMS VIIRS Wildfire Hotspots",
            "cost": "100% Free (Email MAP_KEY)",
            "quota": "5,000 transactions / 10 min",
            "env_keys": ["NASA_FIRMS_MAP_KEY"],
            "configured": firms_ok,
            "signup_url": "https://firms.modaps.eosdis.nasa.gov/api/map_key/",
        },
        {
            "id": "gemini_free",
            "name": "Google Gemini AI Studio Free Tier",
            "cost": "100% Free Tier (No billing required)",
            "quota": "Free RPM/TPM tier for Chat, Vision, STT, TTS",
            "env_keys": ["GEMINI_API_KEY"],
            "configured": gemini_ok,
            "signup_url": "https://aistudio.google.com/apikey",
        },
    ]

    return {
        "ok": True,
        "paid_apis_count": 0,
        "zero_key_count": len(zero_key_apis),
        "free_key_count": len(free_key_apis),
        "free_key_configured_count": sum(1 for item in free_key_apis if item["configured"]),
        "zero_key_apis": zero_key_apis,
        "free_key_apis": free_key_apis,
    }
