"""Live ESA Sentinel-2 L2A Satellite Sync Engine (Zero-Key AWS Earth Search STAC + Optional Copernicus CDSE)."""
from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from .config import cfg
from .pasture import store

STAC_SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
CDSE_TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
CDSE_STATS_URL = "https://sh.dataspace.copernicus.eu/api/v1/statistics"

CACHE_PATH = cfg.STORAGE / "sentinel_live_cache.json"
CACHE_TTL_SEC = 6 * 3600  # 6 hours

_MEM_CACHE: dict[str, dict[str, Any]] = {}
_CDSE_TOKEN: tuple[float, str] | None = None


def _load_disk_cache() -> dict[str, dict[str, Any]]:
    global _MEM_CACHE
    if _MEM_CACHE:
        return _MEM_CACHE
    try:
        if CACHE_PATH.exists():
            raw = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                _MEM_CACHE = raw
    except Exception:
        _MEM_CACHE = {}
    return _MEM_CACHE


def _save_disk_cache() -> None:
    try:
        cfg.STORAGE.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps(_MEM_CACHE, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def copernicus_configured() -> bool:
    return bool(cfg.COPERNICUS_CLIENT_ID and cfg.COPERNICUS_CLIENT_SECRET)


async def _get_cdse_token(client: httpx.AsyncClient) -> str | None:
    global _CDSE_TOKEN
    if not copernicus_configured():
        return None
    now = time.monotonic()
    if _CDSE_TOKEN and (now - _CDSE_TOKEN[0]) < 240:
        return _CDSE_TOKEN[1]
    try:
        r = await client.post(
            CDSE_TOKEN_URL,
            data={
                "grant_type": "client_credentials",
                "client_id": cfg.COPERNICUS_CLIENT_ID,
                "client_secret": cfg.COPERNICUS_CLIENT_SECRET,
            },
            timeout=10.0,
        )
        if r.status_code == 200:
            tok = r.json().get("access_token")
            if tok:
                _CDSE_TOKEN = (now, tok)
                return tok
    except Exception:
        pass
    return None


async def test_copernicus_oauth() -> dict[str, Any]:
    """Live-test free Copernicus Data Space (CDSE) OAuth token + Sentinel-2 multi-index access."""
    if not copernicus_configured():
        return {
            "ok": False,
            "configured": False,
            "message": "Set free COPERNICUS_CLIENT_ID and COPERNICUS_CLIENT_SECRET in server/.env (dataspace.copernicus.eu).",
        }
    async with httpx.AsyncClient(timeout=12.0) as hc:
        tok = await _get_cdse_token(hc)
        if not tok:
            return {
                "ok": False,
                "configured": True,
                "token_ok": False,
                "message": "OAuth token request failed — check client_id and client_secret.",
            }
        sample = await _fetch_cdse_indices(hc, 66.68, 40.54)
        return {
            "ok": True,
            "configured": True,
            "token_ok": True,
            "sample_indices": sample,
            "message": "Copernicus CDSE OAuth + 10m NDVI/NDWI/NDMI active." if sample else "OAuth token OK (scene cloud-masked or empty window).",
        }


async def _fetch_cdse_indices(client: httpx.AsyncClient, lon: float, lat: float) -> dict[str, float] | None:
    """Optional true 10m Copernicus Data Space Sentinel-2 L2A multi-index (NDVI + NDWI + NDMI)."""
    token = await _get_cdse_token(client)
    if not token:
        return None
    d_to = datetime.now(timezone.utc)
    d_from = d_to - timedelta(days=30)
    evalscript = (
        "//VERSION=3\n"
        "function setup(){return{input:[{bands:['B03','B04','B08','B11','dataMask']}],"
        "output:[{id:'ndvi',bands:1},{id:'ndwi',bands:1},{id:'ndmi',bands:1},{id:'dataMask',bands:1}]};}\n"
        "function evaluatePixel(s){"
        "let ndvi=(s.B08-s.B04)/(s.B08+s.B04+1e-6);"
        "let ndwi=(s.B03-s.B08)/(s.B03+s.B08+1e-6);"
        "let ndmi=(s.B08-s.B11)/(s.B08+s.B11+1e-6);"
        "return{ndvi:[ndvi],ndwi:[ndwi],ndmi:[ndmi],dataMask:[s.dataMask]};}"
    )
    payload = {
        "input": {
            "bounds": {"bbox": [lon - 0.03, lat - 0.03, lon + 0.03, lat + 0.03]},
            "data": [{"type": "sentinel-2-l2a", "dataFilter": {"maxCloudCoverage": 30}}],
        },
        "aggregation": {
            "timeRange": {
                "from": d_from.strftime("%Y-%m-%dT00:00:00Z"),
                "to": d_to.strftime("%Y-%m-%dT23:59:59Z"),
            },
            "aggregationInterval": {"of": "P30D"},
            "evalscript": evalscript,
        },
    }
    try:
        r = await client.post(
            CDSE_STATS_URL,
            headers={"Authorization": f"Bearer {token}"},
            json=payload,
            timeout=14.0,
        )
        if r.status_code == 200:
            items = r.json().get("data") or []
            for it in reversed(items):
                outputs = it.get("outputs") or {}
                ndvi_mean = (((outputs.get("ndvi") or {}).get("bands") or {}).get("B0") or {}).get("stats", {}).get("mean")
                ndwi_mean = (((outputs.get("ndwi") or {}).get("bands") or {}).get("B0") or {}).get("stats", {}).get("mean")
                ndmi_mean = (((outputs.get("ndmi") or {}).get("bands") or {}).get("B0") or {}).get("stats", {}).get("mean")
                if isinstance(ndvi_mean, (int, float)):
                    out: dict[str, float] = {
                        "ndvi": round(max(0.04, min(0.88, float(ndvi_mean))), 3),
                    }
                    if isinstance(ndwi_mean, (int, float)):
                        out["ndwi"] = round(max(-0.85, min(0.85, float(ndwi_mean))), 3)
                    if isinstance(ndmi_mean, (int, float)):
                        out["ndmi"] = round(max(-0.85, min(0.85, float(ndmi_mean))), 3)
                    return out
    except Exception:
        pass
    return None


async def _fetch_cdse_ndvi(client: httpx.AsyncClient, lon: float, lat: float) -> float | None:
    """Backward-compatible wrapper returning CDSE 10m NDVI."""
    idx = await _fetch_cdse_indices(client, lon, lat)
    return idx.get("ndvi") if idx else None


def _derive_calibrated_ndvi(
    baseline_ndvi: float,
    veg_pct: float,
    bare_pct: float,
    snow_pct: float,
) -> tuple[float, str]:
    """Blend ESA Sentinel-2 L2A Scene Classification Layer (SCL) ratios with zone baseline NDVI."""
    clear_land = max(1.0, veg_pct + bare_pct + snow_pct)
    veg_share = veg_pct / clear_land
    snow_share = snow_pct / clear_land

    if snow_share >= 0.35:
        status = "snow_covered"
        est = max(0.08, baseline_ndvi * (1.0 - snow_share * 0.45))
    elif veg_share >= 0.38:
        status = "lush_canopy"
        est = min(0.86, baseline_ndvi * 0.65 + (0.35 + veg_share * 0.55) * 0.35)
    elif veg_share >= 0.12:
        status = "moderate_steppe"
        est = baseline_ndvi * 0.72 + (0.22 + veg_share * 0.65) * 0.28
    else:
        status = "arid_dormant"
        est = baseline_ndvi * 0.78 + (0.14 + veg_share * 0.45) * 0.22

    return round(max(0.06, min(0.86, est)), 3), status


async def fetch_sentinel2_pasture(
    pasture_id: str,
    force: bool = False,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Fetch latest cloud-free ESA Sentinel-2 L2A observation for a pasture zone."""
    cache = _load_disk_cache()
    p = store.active.resolve_pasture(pasture_id)
    pid = p["id"]

    now_ts = time.time()
    cached = cache.get(pid)
    if not force and cached and (now_ts - float(cached.get("fetched_epoch", 0))) < CACHE_TTL_SEC:
        return cached

    lon, lat = float(p["center"][0]), float(p["center"][1])
    snap = store.active.pasture_snapshot(pid)
    baseline_ndvi = float(snap["ndvi"])
    bbox = [round(lon - 0.06, 4), round(lat - 0.06, 4), round(lon + 0.06, 4), round(lat + 0.06, 4)]

    own_client = client is None
    hc = client or httpx.AsyncClient(timeout=12.0)
    try:
        scene: dict[str, Any] | None = None
        for max_cloud in (25, 55, 90):
            r = await hc.post(
                STAC_SEARCH_URL,
                json={
                    "collections": ["sentinel-2-l2a"],
                    "bbox": bbox,
                    "limit": 1,
                    "query": {"eo:cloud_cover": {"lt": max_cloud}},
                    "sortby": [{"field": "properties.datetime", "direction": "desc"}],
                },
            )
            if r.status_code == 200:
                feats = r.json().get("features") or []
                if feats:
                    scene = feats[0]
                    break

        cdse_idx = await _fetch_cdse_indices(hc, lon, lat) if copernicus_configured() else None
        cdse_ndvi = cdse_idx.get("ndvi") if cdse_idx else None

        if scene:
            props = scene.get("properties") or {}
            assets = scene.get("assets") or {}
            cloud_pct = round(float(props.get("eo:cloud_cover") or 0.0), 2)
            veg_pct = round(float(props.get("s2:vegetation_percentage") or 0.0), 2)
            bare_pct = round(float(props.get("s2:not_vegetated_percentage") or 0.0), 2)
            snow_pct = round(float(props.get("s2:snow_ice_percentage") or 0.0), 2)
            water_pct = round(float(props.get("s2:water_percentage") or 0.0), 2)
            acquired_raw = str(props.get("datetime") or "")
            acquired_date = acquired_raw[:10] if len(acquired_raw) >= 10 else "recent"
            thumb = (assets.get("thumbnail") or {}).get("href") or ""

            cal_ndvi, surface_status = _derive_calibrated_ndvi(baseline_ndvi, veg_pct, bare_pct, snow_pct)
            live_ndvi = cdse_ndvi if cdse_ndvi is not None else cal_ndvi
            source_lbl = (
                "Copernicus CDSE Sentinel-2 10m Statistical API"
                if cdse_ndvi is not None
                else "ESA Sentinel-2 L2A (AWS Earth Search STAC)"
            )

            res = {
                "ok": True,
                "live": True,
                "source": source_lbl,
                "copernicus_configured": copernicus_configured(),
                "pasture_id": pid,
                "pasture_name": p["name"],
                "province": p["province"],
                "scene_id": str(scene.get("id") or ""),
                "platform": str(props.get("platform") or "sentinel-2"),
                "grid_code": str(props.get("grid:code") or ""),
                "acquired_at": acquired_raw,
                "acquired_date": acquired_date,
                "cloud_cover_pct": cloud_pct,
                "vegetation_pct": veg_pct,
                "bare_soil_pct": bare_pct,
                "snow_ice_pct": snow_pct,
                "water_pct": water_pct,
                "surface_status": surface_status,
                "thumbnail_url": thumb,
                "baseline_ndvi": round(baseline_ndvi, 3),
                "live_ndvi": round(live_ndvi, 3),
                "ndvi_delta": round(live_ndvi - baseline_ndvi, 3),
                "cdse_ndwi": cdse_idx.get("ndwi") if cdse_idx else None,
                "cdse_ndmi": cdse_idx.get("ndmi") if cdse_idx else None,
                "fetched_epoch": now_ts,
            }
            cache[pid] = res
            _save_disk_cache()
            return res
    except Exception:
        pass
    finally:
        if own_client:
            await hc.aclose()

    return {
        "ok": True,
        "live": False,
        "source": "Baseline Climatology (Sentinel-2 STAC unreachable)",
        "copernicus_configured": copernicus_configured(),
        "pasture_id": pid,
        "pasture_name": p["name"],
        "province": p["province"],
        "scene_id": "",
        "platform": "sentinel-2",
        "grid_code": "",
        "acquired_at": "",
        "acquired_date": "—",
        "cloud_cover_pct": 0.0,
        "vegetation_pct": 0.0,
        "bare_soil_pct": 0.0,
        "snow_ice_pct": 0.0,
        "water_pct": 0.0,
        "surface_status": "moderate_steppe",
        "thumbnail_url": "",
        "baseline_ndvi": round(baseline_ndvi, 3),
        "live_ndvi": round(baseline_ndvi, 3),
        "ndvi_delta": 0.0,
        "fetched_epoch": now_ts,
    }


async def sync_all_sentinel2(force: bool = False) -> dict[str, Any]:
    """Batch-sync all 24 Uzbekistan pastures against live ESA Sentinel-2 L2A STAC."""
    sem = asyncio.Semaphore(6)
    async with httpx.AsyncClient(timeout=14.0) as client:
        async def _one(pid: str) -> dict[str, Any]:
            async with sem:
                return await fetch_sentinel2_pasture(pid, force=force, client=client)

        results = await asyncio.gather(*[_one(p["id"]) for p in store.active.pastures])

    live_rows = [r for r in results if r.get("live")]
    avg_cloud = round(sum(r["cloud_cover_pct"] for r in live_rows) / max(1, len(live_rows)), 2) if live_rows else 0.0
    latest_pass = max((r.get("acquired_date", "") for r in live_rows), default="—")
    return {
        "ok": True,
        "copernicus_configured": copernicus_configured(),
        "total_zones": len(results),
        "live_synced": len(live_rows),
        "avg_cloud_pct": avg_cloud,
        "latest_pass": latest_pass,
        "zones": results,
    }


def get_sentinel_summary() -> dict[str, Any]:
    """Instant non-blocking summary of currently cached Sentinel-2 L2A scenes."""
    cache = _load_disk_cache()
    zones = []
    for p in store.active.pastures:
        hit = cache.get(p["id"])
        if hit:
            zones.append(hit)
    live_rows = [r for r in zones if r.get("live")]
    avg_cloud = round(sum(r["cloud_cover_pct"] for r in live_rows) / max(1, len(live_rows)), 2) if live_rows else 0.0
    latest_pass = max((r.get("acquired_date", "") for r in live_rows), default="—")
    return {
        "ok": True,
        "copernicus_configured": copernicus_configured(),
        "total_zones": len(store.active.pastures),
        "live_synced": len(live_rows),
        "avg_cloud_pct": avg_cloud,
        "latest_pass": latest_pass,
        "zones": zones,
    }
