"""AgroPulse Uzbekistan FastAPI entry point."""
from __future__ import annotations

from contextlib import asynccontextmanager
import asyncio
import base64
import hmac
import json
import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from . import flood, innovation, knowledge, open_science, orchestrator, sentinel, telegram_bot, tour_planner, visits_db
from .config import cfg
from .gemini import GeminiClient, GeminiError, health_registry
from .llm import build_llm
from .pasture import PastureError, init_store, store
from .tts import TTSCache, TTSError, build_provider, clean_for_speech, default_provider_for_lang, list_tts_engines
from .usage import usage


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_store()
    knowledge.rebuild()
    telegram_bot.start_poller()
    try:
        yield
    finally:
        await telegram_bot.stop_poller()


app = FastAPI(title="AgroPulse Uzbekistan API", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-TTS-Cached", "X-TTS-Chars", "X-TTS-Provider", "X-TTS-Voice"],
)

tts_cache = TTSCache(cfg.STORAGE / "tts_cache")


def llm_status() -> dict:
    llm = build_llm()
    return {
        "provider": llm.name,
        "model": llm.model,
        "is_test_double": llm.name == "mock",
        "configured": llm.configured,
        "key_slot": "gemini" if cfg.GEMINI_API_KEY else "none",
    }


@app.get("/api/health")
def health():
    ds = store.active
    caps = health_registry.snapshot()
    return {
        "ok": True,
        "app": "AgroPulse Uzbekistan",
        "dataset_version": ds.version,
        "dataset_fingerprint": ds.fingerprint,
        "dataset_status": ds.status,
        "pasture_count": len(ds.pastures),
        "llm": llm_status(),
        "tts": {"provider": build_provider().name, "voice": build_provider().voice, "model": build_provider().model},
        "tts_engines": list_tts_engines(),
        "capabilities": caps,
        "telegram_configured": caps["telegram"]["configured"],
        "telegram_bot": cfg.TELEGRAM_BOT_USERNAME,
        "telegram": {"configured": bool(cfg.TELEGRAM_BOT_TOKEN), "bot": cfg.TELEGRAM_BOT_USERNAME},
        "firms_configured": bool(cfg.NASA_FIRMS_MAP_KEY),
        "firms": {"configured": bool(cfg.NASA_FIRMS_MAP_KEY)},
        "copernicus": {"configured": bool(cfg.COPERNICUS_CLIENT_ID and cfg.COPERNICUS_CLIENT_SECRET)},
        "flood": {"available": flood.available(), "challenge": "Challenge 1 - Sardoba Dam Breach"},
    }


@app.post("/api/health/verify-ai")
async def verify_ai_health(probe: bool = Query(default=True)):
    caps = await GeminiClient().probe_capabilities(probe_live=probe)
    return {"ok": True, "capabilities": caps, "llm": llm_status()}


# ---------------------------------------------------------------------------
# Uzspace Challenge 1: Sardoba flood extent and exposed assets
# ---------------------------------------------------------------------------
@app.get("/api/flood/summary")
def flood_summary():
    try:
        return flood.summary()
    except FileNotFoundError as exc:
        raise HTTPException(404, {"error": "flood_outputs_missing", "message": str(exc)})


@app.get("/api/flood/bounds")
def flood_bounds():
    try:
        return flood.bounds()
    except FileNotFoundError as exc:
        raise HTTPException(404, {"error": "flood_outputs_missing", "message": str(exc)})


@app.get("/api/flood/validation")
def flood_validation():
    try:
        return flood.validation()
    except FileNotFoundError as exc:
        raise HTTPException(404, {"error": "flood_outputs_missing", "message": str(exc)})


@app.get("/api/flood/priority")
def flood_priority():
    try:
        return {"ok": True, "locations": flood.priority_locations()}
    except FileNotFoundError as exc:
        raise HTTPException(404, {"error": "flood_outputs_missing", "message": str(exc)})


@app.get("/api/flood/layer/{name}")
def flood_layer(name: str):
    if name not in {"aoi", "flood_extent", "exposed_roads", "priority_locations", "validation_points"}:
        raise HTTPException(404, {"error": "unknown_flood_layer", "message": name})
    try:
        return flood.geojson(name)
    except FileNotFoundError as exc:
        raise HTTPException(404, {"error": "flood_outputs_missing", "message": str(exc)})


@app.get("/api/flood/raster/{name}")
def flood_raster(name: str):
    try:
        path = flood.raster_path(name)
    except FileNotFoundError as exc:
        raise HTTPException(404, {"error": "flood_raster_missing", "message": str(exc)})
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


@app.get("/api/pastures")
def list_pastures(month: int | None = Query(default=None)):
    ds = store.active
    m = ds.clamp_month(month)
    return {
        "ok": True,
        "version": ds.version,
        "status": ds.status,
        "title": ds.title,
        "disclosure": ds.raw.get("disclosure"),
        "country": ds.raw.get("country"),
        "months": ds.months,
        "month_index": m,
        "month_label": ds.months[m],
        "livestock_profiles": ds.livestock_profiles,
        "method": ds.raw.get("method"),
        "sources": ds.raw.get("sources"),
        "pastures": ds.list_pastures(m),
    }


@app.get("/api/pastures/geo")
def pastures_geo(month: int | None = Query(default=None)):
    return store.active.geo_payload(month)


@app.get("/api/pastures/compare")
def compare_pastures(
    a: str = Query(...),
    b: str = Query(...),
    month: int | None = Query(default=None),
):
    try:
        return store.active.compare_pastures(a, b, month)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/pastures/ranking")
def rank_pastures(
    metric: str = Query(default="ndvi"),
    order: str = Query(default="best"),
    month: int | None = Query(default=None),
    limit: int = Query(default=12),
):
    return store.active.rank_pastures(metric, order, month, limit)


@app.get("/api/pastures/{pasture_id}")
def get_pasture(pasture_id: str, month: int | None = Query(default=None)):
    try:
        return store.active.pasture_snapshot(pasture_id, month)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.get("/api/pastures/{pasture_id}/soil-weather")
async def get_soil_weather(pasture_id: str):
    try:
        return await store.get_live_soil_weather(pasture_id)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.get("/api/pastures/{pasture_id}/field-waypoints")
def get_field_waypoints(pasture_id: str, month: int | None = Query(default=None)):
    try:
        return store.active.field_waypoints(pasture_id, month)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.get("/api/pastures/{pasture_id}/science-profile")
async def get_science_profile(pasture_id: str, month: int | None = Query(default=None)):
    try:
        sw = await store.get_live_soil_weather(pasture_id)
        return store.active.science_profile(pasture_id, month, sw if sw.get("ok") else None)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.get("/api/tiles/satellite/{z}/{x}/{y}")
async def proxy_satellite_tile(z: int, x: int, y: int):
    max_coord = (1 << z) if 0 <= z <= 16 else 0
    if not (0 <= z <= 16 and 0 <= x < max_coord and 0 <= y < max_coord):
        raise HTTPException(400, "Invalid tile coordinates")
    cache_dir = cfg.STORAGE / "tile_cache" / "sat"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / f"{z}_{x}_{y}.jpg"
    if cache_path.exists():
        return Response(cache_path.read_bytes(), media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})
    url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(url)
            r.raise_for_status()
            cache_path.write_bytes(r.content)
            return Response(r.content, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})
    except Exception as e:
        raise HTTPException(502, f"Satellite tile unavailable: {type(e).__name__}")


@app.get("/api/tiles/dem/{z}/{x}/{y}")
async def proxy_dem_tile(z: int, x: int, y: int):
    max_coord = (1 << z) if 0 <= z <= 15 else 0
    if not (0 <= z <= 15 and 0 <= x < max_coord and 0 <= y < max_coord):
        raise HTTPException(400, "Invalid DEM coordinates")
    cache_dir = cfg.STORAGE / "tile_cache" / "dem"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / f"{z}_{x}_{y}.png"
    if cache_path.exists():
        return Response(cache_path.read_bytes(), media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(url)
            r.raise_for_status()
            cache_path.write_bytes(r.content)
            return Response(r.content, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})
    except Exception as e:
        raise HTTPException(502, f"DEM tile unavailable: {type(e).__name__}")


@app.get("/api/pastures/{pasture_id}/photos")
async def get_region_photos(pasture_id: str):
    try:
        p = store.active.resolve_pasture(pasture_id)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())
    lon, lat = p["center"]
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(
                "https://commons.wikimedia.org/w/api.php",
                params={
                    "action": "query",
                    "generator": "geosearch",
                    "ggscoord": f"{lat}|{lon}",
                    "ggsradius": 10000,
                    "ggslimit": 4,
                    "ggsnamespace": 6,
                    "prop": "imageinfo",
                    "iiprop": "url|extmetadata",
                    "iiurlwidth": 640,
                    "format": "json",
                },
                headers={"User-Agent": "AgroPulseUzbekistan/2.0 (https://github.com/agropulse-uz)"},
            )
            pages = ((r.json().get("query") or {}).get("pages") or {}).values()
            photos = []
            for pg in pages:
                info = (pg.get("imageinfo") or [{}])[0]
                thumb = info.get("thumburl") or info.get("url")
                if thumb and not thumb.lower().endswith(".svg"):
                    photos.append({
                        "title": pg.get("title", "").replace("File:", ""),
                        "url": thumb,
                        "source_url": info.get("descriptionurl"),
                    })
            return {"ok": True, "pasture_id": p["id"], "photos": photos[:4]}
    except Exception:
        return {"ok": True, "pasture_id": p["id"], "photos": []}


class SimBody(BaseModel):
    pasture_id: str
    livestock_type: str = "sheep_goat"
    head_count: int = Field(default=350, ge=10, le=25000)
    month_index: int | None = None
    hay_price_usd_ton: float = Field(default=145.0, ge=20, le=1000)
    rain_delta_pct: float = Field(default=0.0, ge=-60.0, le=40.0)
    temp_delta_c: float = Field(default=0.0, ge=-2.0, le=5.0)


@app.post("/api/pastures/simulate")
def simulate_grazing(body: SimBody):
    try:
        return store.active.simulate_grazing(
            body.pasture_id,
            body.livestock_type,
            body.head_count,
            body.month_index,
            body.rain_delta_pct,
            body.temp_delta_c,
        )
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/pastures/{pasture_id}/migration")
def pasture_migration_routes(
    pasture_id: str,
    month: int | None = None,
    livestock_type: str = "sheep_goat",
    head_count: int = Query(default=350, ge=10, le=25000),
    limit: int = Query(default=3, ge=1, le=6),
):
    try:
        return store.active.compute_migration_routes(pasture_id, month, livestock_type, head_count, limit)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.post("/api/pastures/economics")
def simulate_economics(body: SimBody):
    try:
        return store.active.economics_analysis(
            body.pasture_id, body.livestock_type, body.head_count, body.month_index, body.hay_price_usd_ton
        )
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


class UploadJsonBody(BaseModel):
    filename: str = "hackathon_upload.geojson"
    content: str = Field(min_length=2, max_length=2_000_000)
    title: str | None = None


def _extract_admin_token(request: Request, x_admin_token: str | None = Header(default=None)) -> str:
    if x_admin_token:
        return x_admin_token.strip()
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return ""


def _require_admin_write(request: Request, x_admin_token: str | None = Header(default=None)) -> dict:
    expected = (cfg.OWNER_TOKEN or "").strip()
    supplied = _extract_admin_token(request, x_admin_token)
    if expected:
        if not supplied or not hmac.compare_digest(supplied, expected):
            raise HTTPException(
                401,
                {"error": "admin_auth_required", "message": "Valid X-Admin-Token or Bearer owner token required."},
            )
        return {"authorized": True, "mode": "owner_token"}
    host = (request.client.host if request.client else "") or ""
    if host not in ("127.0.0.1", "::1", "localhost", "testclient"):
        raise HTTPException(
            403,
            {"error": "loopback_only", "message": "OWNER_TOKEN is not configured; mutating admin endpoints allow loopback only."},
        )
    return {"authorized": True, "mode": "loopback"}


class TokenVerifyBody(BaseModel):
    token: str = ""


@app.get("/api/admin/auth-status")
def admin_auth_status(request: Request, x_admin_token: str | None = Header(default=None)):
    expected = (cfg.OWNER_TOKEN or "").strip()
    host = (request.client.host if request.client else "") or ""
    supplied = _extract_admin_token(request, x_admin_token)
    is_loopback = host in ("127.0.0.1", "::1", "localhost", "testclient")
    authorized = bool(supplied and hmac.compare_digest(supplied, expected)) if expected else is_loopback
    return {
        "ok": True,
        "token_required": bool(expected),
        "loopback_only": not bool(expected),
        "authorized": authorized,
        "client_host": host,
    }


@app.post("/api/admin/verify-token")
def admin_verify_token(body: TokenVerifyBody, request: Request, x_admin_token: str | None = Header(default=None)):
    expected = (cfg.OWNER_TOKEN or "").strip()
    supplied = (body.token or "").strip() or _extract_admin_token(request, x_admin_token)
    if not expected:
        host = (request.client.host if request.client else "") or ""
        ok = host in ("127.0.0.1", "::1", "localhost", "testclient")
        return {"ok": ok, "token_required": False, "authorized": ok}
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(401, {"error": "invalid_admin_token", "message": "Invalid owner token."})
    return {"ok": True, "token_required": True, "authorized": True}


@app.post("/api/ingest/preview")
def ingest_preview(body: UploadJsonBody):
    try:
        return store.preview_hackathon_file(body.filename, body.content, body.title)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.post("/api/ingest/preview-file")
async def ingest_preview_file(file: UploadFile = File(...), title: str | None = Form(default=None)):
    raw_bytes = await file.read()
    if len(raw_bytes) > 5_000_000:
        raise HTTPException(413, "File exceeds 5 MB limit.")
    try:
        return store.preview_hackathon_file(file.filename or "upload.geojson", raw_bytes.decode("utf-8"), title)
    except (PastureError, UnicodeDecodeError) as e:
        raise HTTPException(400, {"error": "preview_failed", "message": str(e)})


@app.post("/api/ingest/upload")
def ingest_upload(body: UploadJsonBody, _auth: dict = Depends(_require_admin_write)):
    try:
        ds = store.ingest_hackathon_file(body.filename, body.content, body.title)
        knowledge.rebuild()
        return {
            "ok": True,
            "version": ds.version,
            "status": ds.status,
            "title": ds.title,
            "pasture_count": len(ds.pastures),
            "disclosure": ds.raw.get("disclosure"),
            "provenance": ds.provenance,
        }
    except PastureError as e:
        status = 422 if e.code == "validation_failed" else 400
        raise HTTPException(status, e.to_dict())


@app.post("/api/ingest/file")
async def ingest_multipart(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    _auth: dict = Depends(_require_admin_write),
):
    raw_bytes = await file.read()
    if len(raw_bytes) > 5_000_000:
        raise HTTPException(413, "File exceeds 5 MB limit.")
    try:
        ds = store.ingest_hackathon_file(file.filename or "upload.geojson", raw_bytes.decode("utf-8"), title)
        knowledge.rebuild()
        return {
            "ok": True,
            "version": ds.version,
            "status": ds.status,
            "title": ds.title,
            "pasture_count": len(ds.pastures),
            "disclosure": ds.raw.get("disclosure"),
            "provenance": ds.provenance,
        }
    except PastureError as e:
        status = 422 if e.code == "validation_failed" else 400
        raise HTTPException(status, e.to_dict())
    except UnicodeDecodeError as e:
        raise HTTPException(400, {"error": "upload_failed", "message": str(e)})


@app.post("/api/ingest/reset")
def reset_dataset(_auth: dict = Depends(_require_admin_write)):
    ds = store.reset_default()
    knowledge.rebuild()
    return {"ok": True, "version": ds.version, "status": ds.status, "pasture_count": len(ds.pastures)}


class ChatBody(BaseModel):
    session_id: str = Field(min_length=1, max_length=64)
    request_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=1600)
    dataset_version: str | None = None
    context: dict = {}
    history: list[dict] = []


def sse(ev: dict) -> str:
    return f"event: {ev['event']}\ndata: {json.dumps(ev, ensure_ascii=False)}\n\n"


@app.post("/api/chat")
async def chat(body: ChatBody, request: Request):
    if body.dataset_version and body.dataset_version != store.active_version:
        raise HTTPException(409, {"error": "dataset_changed", "active_version": store.active_version})
    try:
        req = orchestrator.registry.begin(body.request_id, body.session_id, store.active_version)
    except ValueError:
        raise HTTPException(409, {"error": "duplicate_request", "message": "Duplicate request ID."})

    chat_ctx = dict(body.context or {})
    async def gen():
        agen = orchestrator.run(req, body.question, chat_ctx, body.history)
        try:
            async for ev in agen:
                yield sse(ev)
                if await request.is_disconnected():
                    orchestrator.registry.cancel(req.id)
                    break
        finally:
            if not req.finished:
                orchestrator.registry.cancel(req.id)
            await agen.aclose()

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


class CancelBody(BaseModel):
    session_id: str | None = None
    request_id: str | None = None


@app.post("/api/chat/cancel")
def chat_cancel(b: CancelBody):
    ok = orchestrator.registry.cancel(b.request_id) if b.request_id else orchestrator.registry.cancel_session(b.session_id or "")
    return {"cancelled": ok}


class ActionResult(BaseModel):
    request_id: str
    action_id: str
    result: dict


@app.post("/api/actions/result")
def action_result(b: ActionResult):
    return orchestrator.registry.action_result(b.request_id, b.action_id, b.result)


class TTSBody(BaseModel):
    text: str = Field(min_length=1, max_length=1200)
    session_id: str | None = None
    request_id: str | None = None
    scope: str = "data"
    lang: str = "en"
    provider: str | None = Field(default=None, max_length=24)
    allow_fallback: bool = True


@app.get("/api/tts/engines")
def tts_engines():
    return {
        "ok": True,
        "default_provider": cfg.TTS_PROVIDER,
        "defaults_by_lang": {"uz": default_provider_for_lang("uz"), "ru": default_provider_for_lang("ru"), "en": default_provider_for_lang("en")},
        "engines": list_tts_engines(),
    }


@app.post("/api/tts")
async def tts(b: TTSBody):
    text = clean_for_speech(b.text)
    if not text:
        raise HTTPException(400, {"error": "empty_text", "message": "Nothing to speak."})
    prov = build_provider(name=b.provider, lang=b.lang)
    scope_ver = "static" if b.scope == "static" else store.active.version
    key = TTSCache.key(prov, text, scope_ver)
    hdr = {"X-TTS-Provider": prov.name, "X-TTS-Voice": prov.voice, "X-TTS-Model": getattr(prov, "model", "")}
    cached = tts_cache.get_with_mime(key)
    if cached:
        data, mime = cached
        usage.add("tts", requests=1, cache_hits=1)
        return Response(data, media_type=mime, headers={**hdr, "X-TTS-Cached": "1", "X-TTS-Chars": "0"})
    try:
        res = await prov.synthesize(text)
    except TTSError as e:
        if b.allow_fallback and prov.name in ("gemini", "fish") and e.status in (429, 502, 503, 504):
            fb_name = "cheerful" if (b.lang or "").strip().lower()[:2] == "ru" else "edge"
            fb_prov = build_provider(name=fb_name, lang=b.lang)
            fb_key = TTSCache.key(fb_prov, text, scope_ver)
            fb_cached = tts_cache.get_with_mime(fb_key)
            if fb_cached:
                data, mime = fb_cached
                usage.add("tts", requests=1, cache_hits=1)
                return Response(
                    data,
                    media_type=mime,
                    headers={
                        "X-TTS-Provider": fb_prov.name,
                        "X-TTS-Voice": fb_prov.voice,
                        "X-TTS-Model": getattr(fb_prov, "model", ""),
                        "X-TTS-Fallback": fb_prov.name,
                        "X-TTS-Original-Error": e.code,
                        "X-TTS-Cached": "1",
                    },
                )
            try:
                fb_res = await fb_prov.synthesize(text)
                tts_cache.put(fb_key, fb_res.audio, fb_res.mime)
                usage.add("tts", requests=1, characters=fb_res.characters)
                return Response(
                    fb_res.audio,
                    media_type=fb_res.mime,
                    headers={
                        "X-TTS-Provider": fb_prov.name,
                        "X-TTS-Voice": fb_prov.voice,
                        "X-TTS-Model": fb_res.model,
                        "X-TTS-Fallback": fb_prov.name,
                        "X-TTS-Original-Error": e.code,
                        "X-TTS-Cached": "0",
                        "X-TTS-Latency-Ms": str(fb_res.latency_ms),
                    },
                )
            except TTSError:
                pass
        usage.add("tts", errors=1)
        h = {"Retry-After": str(int(e.retry_after))} if e.retry_after else {}
        return JSONResponse({"error": e.code, "message": e.message, "retry_after": e.retry_after}, status_code=e.status, headers=h)
    tts_cache.put(key, res.audio, res.mime)
    usage.add("tts", requests=1, characters=res.characters)
    return Response(
        res.audio,
        media_type=res.mime,
        headers={**hdr, "X-TTS-Cached": "0", "X-TTS-Chars": str(res.characters), "X-TTS-Latency-Ms": str(res.latency_ms)},
    )


@app.post("/api/stt")
async def stt(audio: UploadFile = File(...), lang: str = Form(default="")):
    data = await audio.read()
    if not data:
        raise HTTPException(400, {"error": "empty_audio", "message": "Recorded audio is empty."})
    if len(data) > 12 * 1024 * 1024:
        raise HTTPException(413, {"error": "audio_too_large", "message": "Recording exceeds 12 MB limit."})
    try:
        res = await GeminiClient().transcribe_audio(
            audio_bytes=data,
            mime_type=audio.content_type or "audio/webm",
            lang=lang,
        )
        return {"ok": True, "text": res["text"], "model": res["model"], "latency_ms": res["latency_ms"]}
    except GeminiError as e:
        h = {"Retry-After": str(int(e.retry_after))} if e.retry_after else {}
        return JSONResponse({"error": e.code, "message": e.message, "retry_after": e.retry_after}, status_code=e.status, headers=h)


# ---- V5 Beyond-Maps Innovation Suite Endpoints ----


class CarbonBody(BaseModel):
    pasture_id: str = "zaamin_alpine"
    area_ha: float | None = Field(default=None, ge=1, le=500000)
    years: int = Field(default=10, ge=1, le=20)
    carbon_price_usd: float = Field(default=24.0, ge=5, le=120)
    management: str = "rotational_4paddock"


@app.post("/api/innovation/carbon")
def innovation_carbon(body: CarbonBody):
    try:
        return innovation.calculate_carbon_credits(
            body.pasture_id, body.area_ha, body.years, body.carbon_price_usd, body.management
        )
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


class InsuranceBody(BaseModel):
    pasture_id: str = "central_kyzylkum"
    livestock_type: str = "sheep_goat"
    head_count: int = Field(default=350, ge=10, le=20000)
    month_index: int | None = None
    strike_drop_pct: float = Field(default=22.0, ge=5, le=60)
    simulated_drought_shock_pct: float = Field(default=0.0, ge=0, le=55)


@app.post("/api/innovation/insurance")
async def innovation_insurance(body: InsuranceBody):
    try:
        return await innovation.simulate_drought_insurance(
            body.pasture_id,
            body.livestock_type,
            body.head_count,
            body.month_index,
            body.strike_drop_pct,
            body.simulated_drought_shock_pct,
        )
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


class RationBody(BaseModel):
    pasture_id: str = "zaamin_alpine"
    ewes: int = Field(default=200, ge=0, le=15000)
    lambs: int = Field(default=120, ge=0, le=15000)
    cattle: int = Field(default=25, ge=0, le=5000)
    month_index: int | None = None


@app.post("/api/innovation/ration")
def innovation_ration(body: RationBody):
    try:
        return innovation.optimize_herd_ration(body.pasture_id, body.ewes, body.lambs, body.cattle, body.month_index)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/innovation/dust-restoration/{pasture_id}")
async def innovation_dust_restoration(pasture_id: str, degraded_ha: float = Query(default=150.0, ge=5.0, le=50000.0)):
    try:
        return await innovation.get_dust_and_restoration(pasture_id, degraded_ha)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.get("/api/innovation/thi-gdd/{pasture_id}")
async def innovation_thi_gdd(pasture_id: str):
    try:
        return await innovation.get_thi_and_gdd_forecast(pasture_id)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.get("/api/innovation/firms-uzbekistan")
async def innovation_firms_uzbekistan():
    return await innovation.fetch_firms_uzbekistan()


@app.get("/api/innovation/wildfire/{pasture_id}")
async def innovation_wildfire(pasture_id: str):
    try:
        return await innovation.get_wildfire_radar(pasture_id)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


class UssdSmsBody(BaseModel):
    text: str = Field(default="*777#", max_length=160)
    pasture_id: str = "zaamin_alpine"


@app.post("/api/innovation/ussd-sms")
def innovation_ussd_sms(body: UssdSmsBody):
    try:
        return innovation.handle_ussd_sms(body.text, body.pasture_id)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/alerts/telegram/status")
async def alerts_telegram_status():
    return await innovation.telegram_bot_status()


class TelegramSendBody(BaseModel):
    chat_id: str = Field(min_length=1, max_length=64)
    pasture_id: str = "zaamin_alpine"
    message: str = Field(min_length=3, max_length=1200)
    include_voice: bool = False


@app.post("/api/alerts/telegram/send")
async def alerts_telegram_send(body: TelegramSendBody, _auth: dict = Depends(_require_admin_write)):
    audio_bytes: bytes | None = None
    if body.include_voice:
        try:
            clean = clean_for_speech(body.message[:480])
            if clean:
                prov = build_provider()
                res = await prov.synthesize(clean)
                audio_bytes = res.audio
        except Exception:
            audio_bytes = None
    try:
        return await innovation.send_telegram_shepherd_alert(
            body.chat_id, body.pasture_id, body.message, body.include_voice, audio_bytes
        )
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


# ---- V10 Automated NASA FIRMS Threat Watch & Live ESA Sentinel-2 L2A Sync ----

@app.get("/api/innovation/firms-threats")
async def innovation_firms_threats(
    radius_km: float = Query(default=45.0, ge=5.0, le=250.0),
    min_frp_mw: float = Query(default=5.0, ge=0.0, le=500.0),
):
    return await innovation.scan_firms_pasture_threats(radius_km=radius_km, min_frp_mw=min_frp_mw)


class FirmsAlertDispatchBody(BaseModel):
    radius_km: float = Field(default=45.0, ge=5.0, le=250.0)
    min_frp_mw: float = Field(default=5.0, ge=0.0, le=500.0)
    lang: str = Field(default="uz", max_length=8)
    chat_id: str = Field(default="", max_length=64)
    pasture_id: str = Field(default="", max_length=64)


@app.post("/api/innovation/firms-alert-dispatch")
async def innovation_firms_alert_dispatch(body: FirmsAlertDispatchBody, _auth: dict = Depends(_require_admin_write)):
    return await innovation.dispatch_firms_telegram_alerts(
        radius_km=body.radius_km,
        min_frp_mw=body.min_frp_mw,
        lang=body.lang,
        chat_id=body.chat_id,
        pasture_id=body.pasture_id,
    )


@app.get("/api/sentinel/summary")
def sentinel_summary():
    return sentinel.get_sentinel_summary()


@app.get("/api/sentinel/pasture/{pasture_id}")
async def sentinel_pasture(pasture_id: str, force: bool = Query(default=False)):
    try:
        return await sentinel.fetch_sentinel2_pasture(pasture_id, force=force)
    except PastureError as e:
        raise HTTPException(404, e.to_dict())


@app.post("/api/sentinel/sync-all")
async def sentinel_sync_all(force: bool = Query(default=False), _auth: dict = Depends(_require_admin_write)):
    return await sentinel.sync_all_sentinel2(force=force)


# ---- V12 NURA Pre-Baked AI Script & Parallel Neural TTS Bundle (Zero Mid-Tour Lag!) ----

class TourPrepareBody(BaseModel):
    tts_lang: str = Field(default="en", max_length=8)
    ui_lang: str = Field(default="en", max_length=8)
    provider: str | None = Field(default=None, max_length=24)
    lines: dict[str, str] = Field(default_factory=dict)


@app.post("/api/tour/prepare")
async def tour_prepare(body: TourPrepareBody):
    """Enrich tour lines with live NASA FIRMS & Sentinel-2 stats and pre-synthesize ALL TTS clips in selected language."""
    firms_count: int | None = None
    try:
        firms = await asyncio.wait_for(innovation.fetch_firms_uzbekistan(), timeout=3.0)
        if firms.get("firms_live"):
            firms_count = int(firms["count"])
    except Exception:
        pass

    s2_sum = sentinel.get_sentinel_summary()
    s2_date = str(s2_sum.get("latest_pass") or "recent")
    zones_count = len(store.active.pastures)

    final_lines: dict[str, str] = {}
    for k, raw in list(body.lines.items())[:24]:
        txt = (
            raw.replace("{firms}", str(firms_count) if firms_count is not None else "unavailable")
            .replace("{s2date}", s2_date)
            .replace("{zones}", str(zones_count))
        )
        final_lines[k] = clean_for_speech(txt)[:420]

    target_lang = (body.ui_lang or body.tts_lang or "en").strip().lower()[:2]
    prov = build_provider(name=body.provider, lang=target_lang)
    sem = asyncio.Semaphore(4)
    audio_map: dict[str, str] = {}
    audio_mime = "audio/wav"

    async def _bake_one(beat_id: str, text: str) -> tuple[str, str, str]:
        if not text:
            return beat_id, "", "audio/wav"
        key = TTSCache.key(prov, text, "static")
        cached = tts_cache.get_with_mime(key)
        if cached:
            data, mime = cached
            usage.add("tts", requests=1, cache_hits=1)
            return beat_id, base64.b64encode(data).decode("ascii"), mime
        async with sem:
            try:
                res = await asyncio.wait_for(prov.synthesize(text), timeout=18.0)
                tts_cache.put(key, res.audio, res.mime)
                usage.add("tts", requests=1, characters=res.characters)
                return beat_id, base64.b64encode(res.audio).decode("ascii"), res.mime
            except Exception:
                return beat_id, "", "audio/wav"

    baked = await asyncio.gather(*[_bake_one(k, v) for k, v in final_lines.items()])
    for k, b64, mime in baked:
        if b64:
            audio_map[k] = b64
            audio_mime = mime

    return {
        "ok": True,
        "lang": target_lang,
        "provider": prov.name,
        "model": getattr(prov, "model", ""),
        "voice": prov.voice,
        "audio_mime": audio_mime,
        "ready_count": len(audio_map),
        "total_count": len(final_lines),
        "live_stats": {
            "zones": zones_count,
            "firms_count": firms_count,
            "sentinel_date": s2_date,
        },
        "lines": final_lines,
        "audio_map": audio_map,
    }


class TourPlanBody(BaseModel):
    lang: str = Field(default="en", max_length=8)
    seed: int | None = None
    recent_routes: list[str] = Field(default_factory=list, max_length=12)
    current_route: str = Field(default="/", max_length=64)


@app.post("/api/tour/plan")
async def tour_plan(body: TourPlanBody):
    """Autonomous AI Tour Director composing a fresh, short, dynamic 5-stop tour."""
    return await tour_planner.plan_dynamic_tour(
        lang=body.lang,
        seed=body.seed,
        recent_routes=body.recent_routes,
        current_route=body.current_route,
    )


class TourAnswerBody(BaseModel):
    question: str = Field(min_length=1, max_length=600)
    lang: str = Field(default="en", max_length=8)
    current_route: str = Field(default="/", max_length=64)
    selected_pasture: str = Field(default="nuratau_piedmont", max_length=64)
    month_index: int = Field(default=4, ge=0, le=11)
    livestock_type: str = Field(default="sheep_goat", max_length=24)
    head_count: int = Field(default=350, ge=50, le=25000)


@app.post("/api/tour/answer")
async def tour_answer(body: TourAnswerBody):
    """Visual Show-and-Prove Q&A: answers any user question with navigable interactive UI proof steps."""
    return await tour_planner.answer_visual_question(
        question=body.question,
        lang=body.lang,
        current_route=body.current_route,
        selected_pasture=body.selected_pasture,
        month_index=body.month_index,
        livestock_type=body.livestock_type,
        head_count=body.head_count,
    )


class VisitCreateBody(BaseModel):
    id: str | None = Field(default=None, max_length=64)
    dataset_version: str | None = Field(default=None, max_length=64)
    pasture_id: str = Field(min_length=2, max_length=80)
    visit_date: str = Field(min_length=8, max_length=20)
    grass_height_cm: float | None = Field(default=None, ge=0.0, le=300.0)
    water_status: str = Field(default="unknown", max_length=16)
    note: str = Field(default="", max_length=1500)
    lat: float | None = Field(default=None, ge=35.0, le=47.0)
    lon: float | None = Field(default=None, ge=54.0, le=75.0)
    photo_b64: str = Field(default="", max_length=450_000)
    source: str = Field(default="web", max_length=32)
    author: str = Field(default="pastoralist", max_length=80)


@app.get("/api/visits")
def list_field_visits(
    pasture_id: str | None = None,
    version: str | None = None,
    limit: int = Query(default=120, ge=1, le=500),
):
    rows = visits_db.list_visits(pasture_id=pasture_id, version=version, limit=limit)
    return {"ok": True, "visits": rows, "stats": visits_db.visit_stats(version=version)}


@app.post("/api/visits")
def create_field_visit(body: VisitCreateBody):
    try:
        zone = store.active.resolve_pasture(body.pasture_id)
    except PastureError:
        zone = {"id": body.pasture_id, "name": body.pasture_id}
    try:
        saved = visits_db.add_visit({
            "dataset_version": body.dataset_version or store.active.version,
            "pasture_id": zone["id"],
            "pasture_name": zone["name"],
            "visit_date": body.visit_date,
            "grass_height_cm": body.grass_height_cm,
            "water_status": body.water_status,
            "note": body.note,
            "lat": body.lat,
            "lon": body.lon,
            "photo_b64": body.photo_b64,
            "source": body.source,
            "author": body.author,
        })
        return {"ok": True, "visit": saved}
    except ValueError as e:
        raise HTTPException(400, {"error": "invalid_visit", "message": str(e)})


@app.delete("/api/visits/{visit_id}")
def delete_field_visit(visit_id: str, _auth=Depends(_require_admin_write)):
    deleted = visits_db.delete_visit(visit_id)
    if not deleted:
        raise HTTPException(404, {"error": "visit_not_found", "message": "Field visit not found."})
    return {"ok": True, "deleted_id": visit_id}


# ---- V19 100% Free Open-Science & Government Feeds (Zero Paid APIs) ----

@app.get("/api/fx/cbu")
async def cbu_exchange_rates(force: bool = Query(default=False)):
    return await open_science.fetch_cbu_exchange_rates(force=force)


@app.get("/api/pastures/{pasture_id}/soilgrids")
async def pasture_soilgrids(pasture_id: str, force: bool = Query(default=False)):
    try:
        return await open_science.fetch_soilgrids_profile(pasture_id, force=force)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/pastures/{pasture_id}/river-discharge")
async def pasture_river_discharge(pasture_id: str, force: bool = Query(default=False)):
    try:
        return await open_science.fetch_river_discharge(pasture_id, force=force)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/pastures/{pasture_id}/flora")
async def pasture_gbif_flora(pasture_id: str, force: bool = Query(default=False)):
    try:
        return await open_science.fetch_gbif_flora(pasture_id, force=force)
    except PastureError as e:
        raise HTTPException(400, e.to_dict())


@app.get("/api/admin/free-apis")
def admin_free_apis(_auth: dict = Depends(_require_admin_write)):
    return open_science.get_free_apis_catalog()


@app.post("/api/admin/free-apis/test-copernicus")
async def admin_test_copernicus(_auth: dict = Depends(_require_admin_write)):
    return await sentinel.test_copernicus_oauth()
