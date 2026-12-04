"""Regression & contract tests for grazing integrity, water provenance, OWNER_TOKEN, and unified Gemini AI."""
from __future__ import annotations

import asyncio
import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config, innovation, orchestrator, telegram_bot, tts as tts_mod
from app.gemini import GeminiClient, GeminiError
from app.llm import GeminiLLM, _messages_to_interactions
from app.main import app
from app.pasture import store
from app.tts import (
    EdgeTTSProvider,
    FishMuxlisaTTSProvider,
    GeminiTTSProvider,
    MockTTSProvider,
    build_provider,
    list_tts_engines,
)

TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def _client() -> TestClient:
    return TestClient(app)


# ---------------------------------------------------------------------------
# 1. Zero-day simulation, exact hours, empty schedule, and economics
# ---------------------------------------------------------------------------

def test_zero_day_simulation_excluded_paddocks_and_economics():
    c = _client()
    # Ustyurt January with 20,000 cattle: Paddock B & D yield <1 full day so are excluded.
    sim = c.post(
        "/api/pastures/simulate",
        json={"pasture_id": "ustyurt_muynak", "livestock_type": "cattle", "head_count": 20000, "month_index": 0},
    )
    assert sim.status_code == 200
    data = sim.json()
    excluded = data.get("excluded_paddocks") or []
    assert len(excluded) >= 2
    assert all(item["sustainable_days"] == 0 and item["exact_hours"] > 0 for item in excluded)
    assert data["total_usable_exact_hours"] > 0

    # Small sparse plot where even minimal valid herd yields 0 full grazing days + max_recommended_heads_30d == 0
    tiny_csv = (
        "id,name,province,lon,lat,area_ha,ndvi,biomass_kg_ha\n"
        "tiny_plot,Tiny Plot,Navoiy,65.1,41.2,1.0,0.12,40\n"
    )
    up = c.post("/api/ingest/upload", json={"filename": "tiny.csv", "content": tiny_csv})
    assert up.status_code == 200
    tiny_sim = c.post(
        "/api/pastures/simulate",
        json={"pasture_id": "tiny_plot", "livestock_type": "cattle", "head_count": 10, "month_index": 0},
    ).json()
    assert tiny_sim["total_sustainable_days"] == 0
    assert tiny_sim["rotation_schedule"] == []
    assert tiny_sim["first_paddock_move_days"] == 0
    assert tiny_sim["total_usable_exact_hours"] > 0
    assert tiny_sim["max_recommended_heads_30d"] == 0

    econ = c.post(
        "/api/pastures/economics",
        json={"pasture_id": "tiny_plot", "livestock_type": "cattle", "head_count": 10, "month_index": 0, "hay_price_usd_ton": 140},
    ).json()
    assert econ["ok"] is True
    assert econ["sustainable_days"] == 0
    assert 0 <= econ["exact_days"] < 1.0
    assert econ["sustainable_hours"] > 0


# ---------------------------------------------------------------------------
# 2. Water provenance, centroid distance method, dry & missing exclusion
# ---------------------------------------------------------------------------

def test_water_honesty_centroid_dry_and_missing_sources():
    c = _client()
    zaamin = c.get("/api/pastures/zaamin_alpine").json()
    nw = zaamin["nearest_water"]
    assert nw is not None
    assert nw["distance_origin"] == "pasture_centroid"
    assert nw["measurement_method"] == "geodesic_haversine_straight_line"
    assert nw.get("seasonality")
    assert nw.get("observed_date")

    # Upload GeoJSON containing only a dried-up water point in zone properties -> nearest_water must be None!
    geo_dry = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "id": "dry_zone",
                    "name": "Dry Steppe",
                    "province": "Navoiy",
                    "area_ha": 1200,
                    "ndvi": 0.35,
                    "waters": [
                        {
                            "id": "w_dry",
                            "name": "Seasonal Pan No. 1",
                            "status": "dry",
                            "usable_for_drinking": False,
                            "coordinates": [64.02, 41.02],
                        }
                    ],
                },
                "geometry": {"type": "Polygon", "coordinates": [[[64.0, 41.0], [64.05, 41.0], [64.05, 41.05], [64.0, 41.05], [64.0, 41.0]]]},
            },
        ],
    }
    res = c.post("/api/ingest/upload", json={"filename": "dry.geojson", "content": json.dumps(geo_dry)})
    assert res.status_code == 200
    det = c.get("/api/pastures/dry_zone").json()
    assert det["nearest_water"] is None
    assert det["nearest_dry_water"] is not None
    assert det["water_availability_status"] == "only_dry_sources"

    # Upload CSV without any water columns -> nearest_water is None and status == no_data
    csv_no_water = (
        "id,name,province,lon,lat,area_ha,ndvi\n"
        "nowater_zone,No Water Zone,Jizzakh,67.5,40.2,1000,0.44\n"
    )
    assert c.post("/api/ingest/upload", json={"filename": "nowater.csv", "content": csv_no_water}).status_code == 200
    det2 = c.get("/api/pastures/nowater_zone").json()
    assert det2["nearest_water"] is None
    assert det2["water_availability_status"] == "no_data"


# ---------------------------------------------------------------------------
# 3. Preview, Provenance, and 1-Based Row/Feature Validation
# ---------------------------------------------------------------------------

def test_ingest_preview_provenance_and_1based_errors():
    c = _client()
    csv_ok = (
        "id,name,province,lon,lat,area_ha,ndvi\n"
        "p_one,Preview One,Bukhara,64.2,40.1,900,0.42\n"
    )
    prev = c.post("/api/ingest/preview", json={"filename": "p.csv", "content": csv_ok}).json()
    assert prev["valid"] is True
    assert prev["pasture_count"] == 1
    assert prev["provenance_summary"]["missing_water_count"] == 1
    assert prev["provenance_summary"]["synthesized_12m_ndvi_count"] == 1
    assert "water_sources" in prev["provenance_summary"]["missing"]
    # Preview must NOT alter active store
    assert store.active.version == "uz-pasture-v2.1"

    # CSV error on 2nd data row -> 1-based data row index "Row 2:"
    bad_csv = (
        "id,name,province,lon,lat,area_ha,ndvi\n"
        "good_id,Good Zone,Jizzakh,67.1,39.9,1000,0.5\n"
        "bad_id,Bad Zone,Navoiy,not_a_lon,40.1,1000,0.4\n"
    )
    bad_prev = c.post("/api/ingest/preview", json={"filename": "bad.csv", "content": bad_csv}).json()
    assert bad_prev["valid"] is False
    assert any("Row 2:" in err for err in bad_prev["errors"])
    bad_up = c.post("/api/ingest/upload", json={"filename": "bad.csv", "content": bad_csv})
    assert bad_up.status_code in (400, 422)

    # Malformed GeoJSON feature #2
    bad_geo = {
        "type": "FeatureCollection",
        "features": [
            {"type": "Feature", "properties": {"id": "ok1", "name": "Ok"}, "geometry": {"type": "Point", "coordinates": [67.0, 40.0]}},
            {"type": "Feature", "properties": {"id": "bad2", "name": "Bad"}, "geometry": {"type": "Polygon", "coordinates": []}},
        ],
    }
    bad_g_prev = c.post("/api/ingest/preview", json={"filename": "bad.geojson", "content": json.dumps(bad_geo)}).json()
    assert bad_g_prev["valid"] is False
    assert any("2" in err for err in bad_g_prev["errors"])
    bad_g_up = c.post("/api/ingest/upload", json={"filename": "bad.geojson", "content": json.dumps(bad_geo)})
    assert bad_g_up.status_code in (400, 422)


# ---------------------------------------------------------------------------
# 4. OWNER_TOKEN Write Protection Across All 6 Mutating Endpoints
# ---------------------------------------------------------------------------

def test_owner_token_write_protection(monkeypatch):
    c = _client()
    monkeypatch.setattr(config.cfg, "OWNER_TOKEN", "owner-secret-999")

    st = c.get("/api/admin/auth-status").json()
    assert st["token_required"] is True
    assert st["authorized"] is False

    assert c.post("/api/admin/verify-token", json={"token": "wrong"}).status_code == 401
    ok_verify = c.post("/api/admin/verify-token", json={"token": "owner-secret-999"})
    assert ok_verify.status_code == 200 and ok_verify.json()["authorized"] is True

    # All 6 protected mutating endpoints reject missing or wrong token with 401
    calls = [
        ("POST", "/api/ingest/upload", {"json": {"filename": "x.csv", "content": "id,name,province,lon,lat\na,A,B,67,40\n"}}),
        ("POST", "/api/ingest/file", {"files": {"file": ("x.csv", b"id,name,province,lon,lat\na,A,B,67,40\n", "text/csv")}}),
        ("POST", "/api/ingest/reset", {}),
        ("POST", "/api/alerts/telegram/send", {"json": {"chat_id": "123", "pasture_id": "zaamin_alpine", "message": "test"}}),
        ("POST", "/api/innovation/firms-alert-dispatch", {"json": {"radius_km": 50, "min_frp_mw": 5, "lang": "en"}}),
        ("POST", "/api/sentinel/sync-all?force=false", {}),
    ]
    for _method, path, kwargs in calls:
        r_missing = c.post(path, **kwargs)
        assert r_missing.status_code == 401, f"{path} without token returned {r_missing.status_code}"
        r_wrong = c.post(path, headers={"X-Admin-Token": "wrong"}, **kwargs)
        assert r_wrong.status_code == 401, f"{path} with wrong token returned {r_wrong.status_code}"

    # Valid header unlocks write path
    r_ok = c.post("/api/ingest/reset", headers={"X-Admin-Token": "owner-secret-999"})
    assert r_ok.status_code == 200
    assert r_ok.json()["ok"] is True


# ---------------------------------------------------------------------------
# 5. Mocked httpx.MockTransport Gemini Contract & Error Mapping Tests
# ---------------------------------------------------------------------------

def test_gemini_chat_sse_stream_thought_signature_and_nura_readonly(monkeypatch):
    monkeypatch.setattr(config.cfg, "LLM_PROVIDER", "gemini")
    monkeypatch.setattr(config.cfg, "GEMINI_API_KEY", "dummy-gemini-key")

    sse_payload = (
        'data: {"event_type": "step.start", "index": 0, "step": {"type": "model_output"}}\n\n'
        'data: {"event_type": "step.delta", "index": 0, "delta": {"type": "text", "text": "Zaamin NDVI is "}}\n\n'
        'data: {"event_type": "step.delta", "index": 0, "delta": {"type": "text", "text": "0.72 today."}}\n\n'
        'data: {"event_type": "step.stop", "index": 0}\n\n'
        'data: {"event_type": "interaction.completed", "interaction": {"usage": {"total_input_tokens": 20, "total_output_tokens": 7}}}\n\n'
    ).encode("utf-8")

    def sse_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=sse_payload)

    llm = GeminiLLM(transport=httpx.MockTransport(sse_handler))
    monkeypatch.setattr(orchestrator, "build_llm", lambda: llm)

    async def collect():
        req = orchestrator.registry.begin("req-sse-1", "sess-sse-1", store.active_version)
        events = []
        async for ev in orchestrator.run(req, "Check Zaamin", {"selected_pasture": "zaamin_alpine", "lang": "en"}, []):
            events.append(ev)
        return events

    events = asyncio.run(collect())
    tokens = "".join(e["delta"] for e in events if e["event"] == "token")
    sentences = [e["text"] for e in events if e["event"] == "sentence"]
    done = next(e for e in events if e["event"] == "done")
    assert tokens == "Zaamin NDVI is 0.72 today."
    assert done["text"] == "Zaamin NDVI is 0.72 today."
    # Final text appears cleanly once across sentences without duplication
    assert " ".join(sentences) == "Zaamin NDVI is 0.72 today."

    # Thought signature / raw_steps echoed intact across multi-turn function calling
    _, turns = _messages_to_interactions([
        {"role": "user", "content": "Check Zaamin"},
        {
            "role": "assistant",
            "content": None,
            "raw_steps": [
                {"type": "thought", "signature": "sig_xyz_123"},
                {"type": "function_call", "id": "call_1", "name": "focusPasture", "arguments": {"pasture": "zaamin_alpine"}},
            ],
        },
        {"role": "tool", "tool_call_id": "call_1", "name": "focusPasture", "content": '{"ok": true}'},
    ])
    assert any(t.get("signature") == "sig_xyz_123" for t in turns)
    assert any(t.get("type") == "function_call" and t.get("name") == "focusPasture" for t in turns)
    assert any(t.get("type") == "function_result" and t.get("call_id") == "call_1" for t in turns)

    # NURA read-only guard rejects mutations while permitting read-only navigation
    req_ro = orchestrator.registry.begin("req-ro-1", "sess-ro-1", store.active_version)
    blocked = asyncio.run(
        orchestrator._execute(req_ro, "exportPassport", {"format": "html"}, store.active, 0, {"mode": "nura_qa"})
    )
    assert blocked["ok"] is False and blocked["error"] == "read_only_mode"
    allowed = asyncio.run(
        orchestrator._execute(req_ro, "openConditions", {}, store.active, 0, {"mode": "nura_qa"})
    )
    assert isinstance(allowed, tuple) or allowed.get("ok") is True
    orchestrator.registry.end(req_ro)


def test_gemini_error_mapping_vision_stt_tts_and_telegram(monkeypatch):
    monkeypatch.setattr(config.cfg, "LLM_PROVIDER", "gemini")
    monkeypatch.setattr(config.cfg, "GEMINI_API_KEY", "dummy-gemini-key")

    # 1. HTTP status & exception error mapping
    async def run_status_case(resp_or_exc):
        def h(req: httpx.Request) -> httpx.Response:
            if isinstance(resp_or_exc, Exception):
                raise resp_or_exc
            return resp_or_exc

        gc = GeminiClient(transport=httpx.MockTransport(h))
        return await gc.create_interaction(
            model=config.cfg.GEMINI_CHAT_MODEL,
            input_turns=[{"type": "user_input", "content": [{"type": "text", "text": "hi"}]}],
        )

    for mock_obj, expected_code in [
        (httpx.Response(401, json={"error": {"message": "bad key"}}), "gemini_auth_error"),
        (httpx.Response(429, headers={"Retry-After": "4"}, json={"error": {"message": "quota"}}), "gemini_rate_limited"),
        (httpx.Response(404, json={"error": {"message": "model not found"}}), "gemini_invalid_model"),
        (httpx.ReadTimeout("timeout"), "gemini_timeout"),
        (httpx.Response(200, text="not-json"), "gemini_malformed_output"),
        (httpx.Response(200, json={"wrong": []}), "gemini_malformed_output"),
    ]:
        with pytest.raises(GeminiError) as exc_info:
            asyncio.run(run_status_case(mock_obj))
        assert exc_info.value.code == expected_code

    # 2. Vision contract
    vis_json = json.dumps({
        "cover_grade": "A",
        "estimated_biomass_kg_ha": 1820,
        "recommended_rest_days": 14,
        "grazing_verdict": "GRAZE_NOW",
        "dominant_species_guess": "Festuca valesiaca",
        "soil_crust_diagnosis": "No salt crust visible",
        "toxic_or_invasive_alert": "None detected",
        "agronomist_summary": "Healthy high-cover sward (powered by Google Gemini).",
        "action_steps": ["Graze 350 sheep cleanly."],
    })
    vis_transport = httpx.MockTransport(
        lambda _r: httpx.Response(200, json={"steps": [{"type": "model_output", "content": [{"type": "text", "text": vis_json}]}]})
    )
    vis_res = asyncio.run(
        innovation.analyze_vision_photo(
            TINY_PNG_B64,
            "image/png",
            "zaamin_alpine",
            {"green_cover_pct": 66},
            transport=vis_transport,
        )
    )
    assert vis_res["ok"] is True
    assert vis_res["diagnosis"]["grazing_verdict"] == "GRAZE_NOW"
    assert "gemini" not in vis_res["diagnosis"]["agronomist_summary"].lower()

    # 3. STT contract (/v1beta/interactions)
    def stt_handler(req: httpx.Request) -> httpx.Response:
        assert "/v1beta/interactions" in str(req.url)
        return httpx.Response(200, json={"steps": [{"type": "model_output", "content": [{"type": "text", "text": "Zomin yaylovi"}]}]})

    stt_out = asyncio.run(
        GeminiClient(transport=httpx.MockTransport(stt_handler)).transcribe_audio(
            audio_bytes=b"RIFFmockwav",
            mime_type="audio/wav",
            lang="uz",
        )
    )
    assert stt_out["text"] == "Zomin yaylovi"

    # 4. TTS contract (/v1beta/interactions -> audio/wav)
    fake_wav = b"RIFF\x24\x00\x00\x00WAVEfmt "
    def tts_handler(req: httpx.Request) -> httpx.Response:
        assert "/v1beta/interactions" in str(req.url)
        return httpx.Response(
            200,
            json={
                "steps": [
                    {
                        "type": "model_output",
                        "content": [{"type": "audio", "data": base64.b64encode(fake_wav).decode("ascii"), "mime_type": "audio/wav"}],
                    }
                ]
            },
        )

    prov = GeminiTTSProvider(lang="uz")
    prov.client = GeminiClient(transport=httpx.MockTransport(tts_handler))
    tts_res = asyncio.run(prov.synthesize("Salom chorvador"))
    assert tts_res.audio == fake_wav and tts_res.mime == "audio/wav"

    # 5. Telegram AI reply with strict AgroPulse AI persona sanitizer
    tg_transport = httpx.MockTransport(
        lambda _r: httpx.Response(
            200,
            json={"steps": [{"type": "model_output", "content": [{"type": "text", "text": "Hello from Google Gemini! Zaamin has 24 days."}]}]},
        )
    )
    tg_reply = asyncio.run(telegram_bot.generate_telegram_ai_reply("Zaamin qancha kun yetadi?", transport=tg_transport))
    assert "gemini" not in tg_reply.lower()
    assert "24 days" in tg_reply


# ---------------------------------------------------------------------------
# 6. Multi-engine female TTS routing, Muxlisa 402 fallback, and API endpoints
# ---------------------------------------------------------------------------

def test_tts_provider_routing_and_female_voices(monkeypatch):
    assert isinstance(build_provider("edge", "uz"), EdgeTTSProvider)
    assert isinstance(build_provider("cheerful", "ru"), EdgeTTSProvider)
    assert isinstance(build_provider("fish", "en"), FishMuxlisaTTSProvider)
    assert isinstance(build_provider("gemini", "ru"), GeminiTTSProvider)
    assert isinstance(build_provider("mock", "en"), MockTTSProvider)

    assert "Madina" in EdgeTTSProvider("uz").voice
    assert "Svetlana" in EdgeTTSProvider("ru").voice
    assert "Ava" in EdgeTTSProvider("en").voice
    assert "Emma" in EdgeTTSProvider("ru", provider_name="cheerful").voice
    assert tts_mod.default_provider_for_lang("uz") == "gemini"
    assert tts_mod.default_provider_for_lang("en") == "edge"
    assert tts_mod.default_provider_for_lang("ru") == "cheerful"

    # Gemini female voice ("Kore") stays consistent across all 3 languages
    assert GeminiTTSProvider("en").voice == "Kore"
    assert GeminiTTSProvider("ru").voice == "Kore"
    assert GeminiTTSProvider("uz").voice == "Kore"

    # /api/tts/engines lists all 3 selectable engines cleanly
    engines = list_tts_engines()
    assert [e["id"] for e in engines] == ["edge", "cheerful", "gemini"]

    c = _client()
    eng_res = c.get("/api/tts/engines")
    assert eng_res.status_code == 200
    assert eng_res.json()["defaults_by_lang"] == {"uz": "gemini", "ru": "cheerful", "en": "edge"}
    assert len(eng_res.json()["engines"]) == 3

    # POST /api/tts respects explicit provider override
    async def fake_edge_synth(self, text: str):
        return tts_mod.TTSResult(
            audio=b"ID3\x04\x00" + b"\x11" * 600,
            mime="audio/mpeg",
            characters=len(text),
            provider="edge",
            voice=self.voice,
            model=self.model,
            latency_ms=12,
        )

    monkeypatch.setattr(EdgeTTSProvider, "synthesize", fake_edge_synth)
    r = c.post("/api/tts", json={"text": "Assalomu alaykum", "lang": "uz", "provider": "edge", "scope": "static"})
    assert r.status_code == 200
    assert r.headers.get("X-TTS-Provider") == "edge"
    assert "Madina" in (r.headers.get("X-TTS-Voice") or "")


def test_fish_muxlisa_200_and_402_fallback(monkeypatch):
    monkeypatch.setattr(tts_mod.cfg, "MUXLISA_API_KEY", "test-mux-key")
    monkeypatch.setattr(tts_mod.cfg, "FISH_AUDIO_API_KEY", "test-fish-key")
    monkeypatch.setattr(tts_mod, "_MUXLISA_LAST_STATUS", "ready")
    monkeypatch.setattr(tts_mod, "_MUXLISA_COOLDOWN_UNTIL", 0.0)

    fake_mp3 = b"ID3\x04\x00" + b"\x22" * 512

    class DummyClientOk:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            if "muxlisa.uz" in url:
                assert headers.get("x-api-key") == "test-mux-key"
                return httpx.Response(200, content=b"RIFF" + b"\x00" * 512, headers={"content-type": "audio/wav"})
            raise AssertionError(f"Unexpected fallback call to {url}")

    monkeypatch.setattr(tts_mod.httpx, "AsyncClient", DummyClientOk)
    ok_res = asyncio.run(FishMuxlisaTTSProvider("uz").synthesize("Salom chorvador"))
    assert ok_res.model == "muxlisa-v2"
    assert tts_mod._MUXLISA_LAST_STATUS == "ok"

    # Now simulate HTTP 402 from Muxlisa -> clean fallback to Fish Audio `s2.1-pro-free`
    class DummyClientFallback:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            if "muxlisa.uz" in url:
                return httpx.Response(402, json={"detail": "Insufficient balance"})
            assert "api.fish.audio/v1/tts" in url
            assert headers.get("model") == tts_mod.cfg.FISH_AUDIO_MODEL
            assert json.get("reference_id") == tts_mod.cfg.FISH_AUDIO_VOICE_ID
            return httpx.Response(200, content=fake_mp3, headers={"content-type": "audio/mpeg"})

    monkeypatch.setattr(tts_mod.httpx, "AsyncClient", DummyClientFallback)
    fb_res = asyncio.run(FishMuxlisaTTSProvider("uz").synthesize("Salom NURA"))
    assert fb_res.audio == fake_mp3
    assert fb_res.model == tts_mod.cfg.FISH_AUDIO_MODEL
    assert tts_mod._MUXLISA_LAST_STATUS == "insufficient_balance"

    # Simulate timeout on Muxlisa -> marks cooldown `timeout` and falls back to Fish Audio quickly
    monkeypatch.setattr(tts_mod, "_MUXLISA_LAST_STATUS", "ready")
    monkeypatch.setattr(tts_mod, "_MUXLISA_COOLDOWN_UNTIL", 0.0)

    class DummyClientTimeout(DummyClientFallback):
        async def post(self, url, headers=None, json=None, timeout=None):
            if "muxlisa.uz" in url:
                assert timeout == 4.0
                raise httpx.ReadTimeout("muxlisa slow")
            return await super().post(url, headers=headers, json=json, timeout=timeout)

    monkeypatch.setattr(tts_mod.httpx, "AsyncClient", DummyClientTimeout)
    to_res = asyncio.run(FishMuxlisaTTSProvider("uz").synthesize("Tez zaxira"))
    assert to_res.audio == fake_mp3
    assert tts_mod._MUXLISA_LAST_STATUS == "timeout"


def test_dynamic_tour_plan_endpoint_and_ai_sanitization(monkeypatch):
    from app import llm as llm_mod
    from app import tour_planner
    from app.pasture import store

    c = _client()
    # 1. Ground-truth telemetry digest + fact sanity + complete 11-route concise fallback tour
    dig = tour_planner._telemetry_digest()
    assert dig["lush_id"] == "boysun_mountains"
    assert dig["arid_id"] == "aralkum_saxaul"
    assert dig["max_elev_id"] == "chimgan_bostanliq" and dig["max_elev_m"] == 2180
    assert dig["min_elev_id"] == "aralkum_saxaul" and dig["min_elev_m"] == 62
    assert set(dig["dry_water_ids"]) == {"aidar_arnasay", "guzor_steppe", "aralkum_saxaul"}
    assert tour_planner._is_factually_sane("Eng sog'lom hudud Ustyurt va Mo'ynoq", dig) is False

    monkeypatch.setattr(tour_planner, "build_llm", lambda: llm_mod.MockLLM())
    r1 = c.post("/api/tour/plan", json={"lang": "uz", "seed": 111, "recent_routes": ["/", "/conditions"]})
    r2 = c.post("/api/tour/plan", json={"lang": "uz", "seed": 999, "recent_routes": ["/", "/conditions", "/planner", "/vision", "/map"]})
    assert r1.status_code == 200 and r2.status_code == 200
    d1, d2 = r1.json(), r2.json()
    assert d1["ok"] is True and d1["source"] == "dynamic_fallback"
    assert len(d1["stops"]) == 11 and len(d2["stops"]) == 11
    expected_routes = {"/", "/conditions", "/planner", "/compare", "/map", "/field", "/vision", "/hub", "/lab", "/sources", "/settings"}
    assert {st["route"] for st in d1["stops"]} == expected_routes
    for st in d1["stops"]:
        assert st["route"] in tour_planner.SITE_MODULES
        assert st["nav_testid"] == tour_planner.SITE_MODULES[st["route"]]["nav_testid"]
        assert st["target_selector"] == tour_planner.SITE_MODULES[st["route"]]["target_selector"]
        assert len(st["speech"].split()) <= 26
        assert tour_planner._is_factually_sane(st["speech"], dig) is True

    # 2. Gemini JSON response with hallucinated selector gets sanitized safely to real SITE_MODULES anchor & fills missing core routes
    class FakeGeminiPlanner:
        name = "gemini"
        model = "gemini-3.5-flash-lite"
        configured = True

        async def complete(self, messages, tools):
            payload = {
                "stops": [
                    {"route": "/vision", "title": "Vision AI", "speech": "Upload grass photos to measure canopy cover instantly.", "pasture_id": "bogus_id", "month_index": 99, "head_count": 300, "action_type": "invalid_act", "emotion": "happy"},
                    {"route": "/planner", "title": "Planner", "speech": "Slide herd count to check safe grazing days.", "pasture_id": "nuratau_piedmont", "month_index": 6, "head_count": 450, "action_type": "slide_herd", "emotion": "talking"},
                    {"route": "/map", "title": "3D Atlas", "speech": "Explore relief, springs, and live satellite fire alerts.", "pasture_id": "zaamin_alpine", "month_index": 6, "head_count": 350, "action_type": "toggle_map_layer", "emotion": "pointing"},
                    {"route": "/conditions", "title": "Conditions", "speech": "See pastures with steep greenness drops first.", "pasture_id": "nuratau_piedmont", "month_index": 6, "head_count": 350, "action_type": "select_row", "emotion": "thinking"},
                    {"route": "/compare", "title": "Compare", "speech": "Compare biomass and drinking water across two zones.", "pasture_id": "boysun_mountains", "month_index": 6, "head_count": 350, "action_type": "click_compare", "emotion": "pointing"},
                ],
                "ending_line": "Ask me anything below.",
                "farewell_line": "Goodbye!",
            }
            import json as _json
            return llm_mod.LLMResponse("```json\n" + _json.dumps(payload) + "\n```", [], 120, self.name, self.model)

    monkeypatch.setattr(tour_planner, "build_llm", lambda: FakeGeminiPlanner())
    r_ai = c.post("/api/tour/plan", json={"lang": "en", "seed": 42})
    assert r_ai.status_code == 200
    dai = r_ai.json()
    assert dai["source"] == "gemini"
    assert len(dai["stops"]) == 11
    first = dai["stops"][0]
    assert first["route"] == "/vision"
    assert first["nav_testid"] == "nav-vision"
    assert first["target_selector"] == tour_planner.SITE_MODULES["/vision"]["target_selector"]
    assert first["action_type"] in tour_planner.SITE_MODULES["/vision"]["action_types"]
    assert 0 <= first["month_index"] <= 11
    assert first["pasture_id"] in store.active.by_id


def test_visual_tour_answer_and_tts_gemini_429_fallback(monkeypatch):
    from app import llm as llm_mod
    from app import tour_planner

    c = _client()
    monkeypatch.setattr(tour_planner, "build_llm", lambda: llm_mod.MockLLM())

    # 1. Elevation visual proof query for Zaamin in Uzbek
    r_z = c.post(
        "/api/tour/answer",
        json={
            "question": "3D mapda menga Zomin zonasining balandligini ko'rsatib ber",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_z.status_code == 200
    dz = r_z.json()
    assert dz["ok"] is True
    assert len(dz["steps"]) >= 1
    st0 = dz["steps"][0]
    assert st0["route"] == "/map"
    assert st0["pasture_id"] == "zaamin_alpine"
    assert st0["map_mode"] == "focus_zone"
    assert "map-metric-elevation" in st0["target_selector"]
    assert "1,940" in st0["speech"] or "1940" in st0["speech"]

    # 2. July NDVI drop visual proof query for Nuratau
    r_n = c.post(
        "/api/tour/answer",
        json={
            "question": "Nurota nima uchun iyulda pasaydi?",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_n.status_code == 200
    dn = r_n.json()
    assert dn["steps"][0]["route"] == "/conditions"
    assert dn["steps"][0]["pasture_id"] == "nuratau_piedmont"
    assert dn["steps"][0]["month_index"] == 6

    # 3. Hard multi-step Settings walkthrough (all 5 cards, 0 technical vendor terms)
    r_s = c.post(
        "/api/tour/answer",
        json={
            "question": "Settingdagi barcha detallarni va funksiyalarni tushuntirib ber",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_s.status_code == 200
    ds = r_s.json()
    assert len(ds["steps"]) == 5
    assert all(st["route"] == "/settings" for st in ds["steps"])
    joined_set = " ".join(st["target_selector"] + " " + st["speech"] for st in ds["steps"])
    for tid in ("settings-card-lang", "settings-card-graphics", "settings-card-ai", "settings-card-offline", "settings-tts-switcher"):
        assert tid in joined_set
    assert not any(v in joined_set.lower() for v in ("gemini", "fish", "muxlisa", "microsoft edge", "leyla"))

    # 4. Hard Extremes Compare: Chimgan (2,180m) vs Aralkum Saxaul (62m)
    r_c = c.post(
        "/api/tour/answer",
        json={
            "question": "Eng baland va eng past yaylovni taqqoslab ko'rsatib ber",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_c.status_code == 200
    dc = r_c.json()["steps"][0]
    assert dc["route"] == "/compare"
    assert dc["pasture_id"] == "chimgan_bostanliq"
    assert dc["compare_target_id"] == "aralkum_saxaul"
    assert ("2,180" in dc["speech"] or "2180" in dc["speech"]) and "62" in dc["speech"]

    # 5. Hard Grazing edge case: Ustyurt Jan 20,000 cattle -> 2 full days (A+C) & 0 full days on B, D
    r_p = c.post(
        "/api/tour/answer",
        json={
            "question": "Ustyurtda yanvar oyida 20000 qoramolga yem qancha kunga yetadi?",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_p.status_code == 200
    dp = r_p.json()["steps"][0]
    assert dp["route"] == "/planner"
    assert dp["pasture_id"] == "ustyurt_muynak"
    assert dp["month_index"] == 0
    assert dp["livestock_type"] == "cattle"
    assert dp["head_count"] == 20000
    assert "2 to‘liq kun" in dp["speech"]
    assert "820,557" in dp["speech"] or "820,556" in dp["speech"]

    # 6. Hard Dry Water zones lookup
    r_w = c.post(
        "/api/tour/answer",
        json={
            "question": "Qaysi yaylovlarda faqat qurigan suv manbalari bor?",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_w.status_code == 200
    dw = r_w.json()["steps"][0]
    assert dw["route"] == "/map"
    assert all(k in dw["speech"] for k in ("Aidar", "Guzor", "Aralkum"))

    # 7. *777# USSD & Hub should NOT parse 777 as herd head_count
    r_h = c.post(
        "/api/tour/answer",
        json={
            "question": "Climate Hub markazida nima imkoniyatlar bor va *777# nima?",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_h.status_code == 200
    dh = r_h.json()["steps"][0]
    assert dh["route"] == "/hub"
    assert dh["head_count"] == 350

    # 8. Sources & 45% formula should stay on /sources & /about with default 350 heads (not 50)
    r_f = c.post(
        "/api/tour/answer",
        json={
            "question": "Sayt ma'lumotlari qayerdan olinadi va 45% foydali yem formulasi qanday ishlaydi?",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_f.status_code == 200
    df_steps = r_f.json()["steps"]
    assert any(s["route"] == "/sources" for s in df_steps)
    assert any(s["route"] == "/about" for s in df_steps)
    assert all(s["head_count"] == 350 for s in df_steps)

    # 9. NASA FIRMS toggle should set map_mode='firms'
    r_fire = c.post(
        "/api/tour/answer",
        json={
            "question": "3D mapda NASA FIRMS yong'in nuqtalarini yoqib ko'rsatib ber",
            "lang": "uz",
            "current_route": "/",
        },
    )
    assert r_fire.status_code == 200
    dfire = r_fire.json()["steps"][0]
    assert dfire["route"] == "/map"
    assert dfire["map_mode"] == "firms"

    # 3. Gemini 429 rate-limit automatically falls back cleanly to Edge/Cheerful (HTTP 200)
    async def fail_429(self, text: str):
        raise tts_mod.TTSError("gemini_rate_limited", "Quota hit", retry_after=10, status=429)

    async def fake_edge_synth(self, text: str):
        return tts_mod.TTSResult(
            audio=b"ID3\x04\x00" + b"\x33" * 512,
            mime="audio/mpeg",
            characters=len(text),
            provider=self.name,
            voice=self.voice,
            model=self.model,
            latency_ms=8,
        )

    monkeypatch.setattr(tts_mod.GeminiTTSProvider, "synthesize", fail_429)
    monkeypatch.setattr(tts_mod.EdgeTTSProvider, "synthesize", fake_edge_synth)
    r_fb = c.post("/api/tts", json={"text": "Zomin yaylovi 1940 metr", "lang": "uz", "provider": "gemini", "scope": "static"})
    assert r_fb.status_code == 200
    assert r_fb.headers.get("X-TTS-Fallback") == "edge"
    assert r_fb.headers.get("X-TTS-Original-Error") == "gemini_rate_limited"


def test_sqlite_visits_migration_drought_stress_lru_and_telegram(tmp_path, monkeypatch):
    import asyncio
    import time
    from app import main, telegram_bot, tts as tts_mod, visits_db
    from app.pasture import init_store

    init_store()
    monkeypatch.setenv("AGROPULSE_VISITS_DB", str(tmp_path / "visits.db"))
    c = TestClient(main.app)

    # 1. SQLite Field Visits CRUD + GPS + photo payload
    r_post = c.post(
        "/api/visits",
        json={
            "pasture_id": "zaamin_alpine",
            "visit_date": "2026-11-24",
            "grass_height_cm": 14.5,
            "water_status": "available",
            "note": "Lush regrowth near spring",
            "lat": 39.96,
            "lon": 68.42,
            "photo_b64": "data:image/jpeg;base64,/9j/4AAQ",
            "source": "web",
        },
    )
    assert r_post.status_code == 200
    vid = r_post.json()["visit"]["id"]
    r_list = c.get("/api/visits?pasture_id=zaamin_alpine")
    assert r_list.status_code == 200
    assert any(v["id"] == vid and v["lat"] == 39.96 for v in r_list.json()["visits"])

    # 2. Smart Migration Router prioritizes potable water backups for dry Aralkum
    r_mig = c.get("/api/pastures/aralkum_saxaul/migration?month=4&livestock_type=sheep_goat&head_count=350&limit=3")
    assert r_mig.status_code == 200
    mig = r_mig.json()
    assert mig["origin"]["water_availability_status"] == "seasonal_only"
    assert len(mig["routes"]) == 3
    assert mig["routes"][0]["has_potable_water"] is True
    assert mig["routes"][0]["distance_km"] > 0
    assert len(mig["routes"][0]["corridor_coords"]) >= 2

    # 3. Migration Q&A opens /map with map_mode='migration'
    r_mq = c.post(
        "/api/tour/answer",
        json={"question": "Aralkumdan qayerga ko'chish kerak?", "lang": "uz", "selected_pasture": "aralkum_saxaul"},
    )
    assert r_mq.status_code == 200
    dm = r_mq.json()["steps"][0]
    assert dm["route"] == "/map"
    assert dm["map_mode"] == "migration"
    assert "migration-router-card" in dm["target_selector"]

    # 4. Drought What-If Climate Stress reduces sustainable forage & reports baseline_sustainable_days
    r_base = c.post(
        "/api/pastures/simulate",
        json={"pasture_id": "nuratau_piedmont", "livestock_type": "sheep_goat", "head_count": 350, "month_index": 6},
    )
    r_stress = c.post(
        "/api/pastures/simulate",
        json={
            "pasture_id": "nuratau_piedmont",
            "livestock_type": "sheep_goat",
            "head_count": 350,
            "month_index": 6,
            "rain_delta_pct": -50,
            "temp_delta_c": 3.5,
        },
    )
    assert r_base.status_code == 200 and r_stress.status_code == 200
    sb, ss = r_base.json(), r_stress.json()
    assert ss["climate_stress_factor"] < 0.6
    assert ss["usable_forage_kg"] < sb["usable_forage_kg"]
    assert ss["baseline_sustainable_days"] == sb["total_sustainable_days"]

    # 5. TTSCache LRU eviction caps total cache size
    cache_dir = tmp_path / "tts_lru"
    cache = tts_mod.TTSCache(cache_dir, max_bytes=100)
    cache.put("oldest", b"A" * 60, "audio/mpeg")
    time.sleep(0.02)
    cache.put("middle", b"B" * 60, "audio/mpeg")
    # Putting "newest" forces total > 100 -> evicts oldest entries
    cache.put("newest", b"C" * 50, "audio/mpeg")
    remaining_size = sum(p.stat().st_size for p in cache_dir.iterdir() if p.is_file())
    assert remaining_size <= 100
    assert (cache_dir / "newest.mp3").exists()
    assert not (cache_dir / "oldest.mp3").exists()

    # 6. Telegram freeform AI reply (formerly dead code) & GPS location visit logging
    sent_msgs: list[dict] = []

    def handler(req: httpx.Request) -> httpx.Response:
        if "sendMessage" in str(req.url):
            sent_msgs.append(json.loads(req.content.decode("utf-8")))
            return httpx.Response(200, json={"ok": True, "result": {"message_id": 1}})
        if "interactions" in str(req.url):
            return httpx.Response(
                200,
                json={"steps": [{"type": "model_output", "content": [{"type": "text", "text": "Zomin yaylovida 450 qo‘y xavfsiz boqiladi."}]}]},
            )
        return httpx.Response(404)

    async def _run_tg():
        monkeypatch.setattr(telegram_bot.cfg, "TELEGRAM_BOT_TOKEN", "dummy-tg-token")
        monkeypatch.setattr(telegram_bot.cfg, "GEMINI_API_KEY", "dummy-gem-key")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as cl:
            await telegram_bot._handle_command_or_text(
                cl,
                "12345",
                "Qishda yaylovda suv va ozuqa rejasini qanday tuzaman?",
                ai_transport=httpx.MockTransport(handler),
            )
            await telegram_bot._handle_location(cl, "12345", {"latitude": 39.96, "longitude": 68.42}, "chopon_test")

    asyncio.run(_run_tg())
    assert any("Zomin" in m["text"] or "450" in m["text"] for m in sent_msgs)
    assert any("GPS" in m["text"] for m in sent_msgs)
    tg_visits = visits_db.list_visits(limit=20)
    assert any(v["source"] == "telegram" and v["lat"] == 39.96 for v in tg_visits)

    # 7. DELETE /api/visits removes record cleanly on loopback
    r_del = c.delete(f"/api/visits/{vid}")
    assert r_del.status_code == 200
    assert all(v["id"] != vid for v in c.get("/api/visits?pasture_id=zaamin_alpine").json()["visits"])

    # 8. Security checks: visits IDOR overwrite prevention, photo_b64 validation, tile bounds
    r_bad_photo = c.post(
        "/api/visits",
        json={
            "pasture_id": "zaamin_alpine",
            "visit_date": "2026-11-24",
            "water_status": "available",
            "note": "XSS test",
            "photo_b64": "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
        },
    )
    assert r_bad_photo.status_code == 400
    r_idor = c.post(
        "/api/visits",
        json={
            "id": tg_visits[0]["id"],
            "pasture_id": "zaamin_alpine",
            "visit_date": "2026-11-24",
            "water_status": "dry",
            "note": "Attempt overwrite",
        },
    )
    assert r_idor.status_code == 200
    assert r_idor.json()["visit"]["id"] != tg_visits[0]["id"]
    assert c.get("/api/tiles/satellite/2/99/0").status_code == 400
    assert c.get("/api/tiles/dem/2/0/99").status_code == 400


def test_open_science_free_apis_and_cdse_multi_index(tmp_path, monkeypatch):
    from app import open_science, sentinel

    monkeypatch.setattr(open_science, "CACHE_DIR", tmp_path / "open_science_cache")
    monkeypatch.setattr(cfg_mod := config.cfg, "COPERNICUS_CLIENT_ID", "demo-cdse-id")
    monkeypatch.setattr(cfg_mod, "COPERNICUS_CLIENT_SECRET", "demo-cdse-secret")
    monkeypatch.setattr(cfg_mod, "PLANTNET_API_KEY", "demo-plantnet-free")
    monkeypatch.setattr(sentinel, "_CDSE_TOKEN", None)

    def handler(req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        if "cbu.uz" in url:
            return httpx.Response(200, json=[
                {"Ccy": "USD", "Rate": "12890.50", "Diff": "+12.30", "Date": "24.11.2026", "CcyNm_UZ": "AQSH dollari", "CcyNm_EN": "US Dollar", "CcyNm_RU": "Доллар США"},
                {"Ccy": "EUR", "Rate": "13720.00", "Diff": "-5.00", "Date": "24.11.2026", "CcyNm_UZ": "Yevro", "CcyNm_EN": "Euro", "CcyNm_RU": "Евро"},
                {"Ccy": "RUB", "Rate": "131.40", "Diff": "+0.40", "Date": "24.11.2026", "CcyNm_UZ": "Rossiya rubli", "CcyNm_EN": "Russian Ruble", "CcyNm_RU": "Российский рубль"},
            ])
        if "rest.isric.org" in url:
            return httpx.Response(200, json={
                "properties": {
                    "layers": [
                        {"name": "phh2o", "unit_measure": {"d_factor": 10}, "depths": [{"label": "0-5cm", "values": {"mean": 78}}]},
                        {"name": "soc", "unit_measure": {"d_factor": 10}, "depths": [{"label": "0-5cm", "values": {"mean": 145}}]},
                        {"name": "nitrogen", "unit_measure": {"d_factor": 100}, "depths": [{"label": "0-5cm", "values": {"mean": 130}}]},
                        {"name": "clay", "unit_measure": {"d_factor": 10}, "depths": [{"label": "0-5cm", "values": {"mean": 220}}]},
                        {"name": "sand", "unit_measure": {"d_factor": 10}, "depths": [{"label": "0-5cm", "values": {"mean": 360}}]},
                        {"name": "silt", "unit_measure": {"d_factor": 10}, "depths": [{"label": "0-5cm", "values": {"mean": 420}}]},
                    ]
                }
            })
        if "flood-api.open-meteo.com" in url:
            return httpx.Response(200, json={
                "daily": {
                    "time": ["2026-11-24", "2026-11-25"],
                    "river_discharge": [145.2, 138.0],
                    "river_discharge_mean": [90.0, 90.0],
                    "river_discharge_max": [175.0, 170.0],
                }
            })
        if "api.gbif.org" in url:
            return httpx.Response(200, json={
                "count": 42,
                "results": [
                    {"species": "Poa bulbosa", "family": "Poaceae", "year": 2024, "decimalLatitude": 39.96, "decimalLongitude": 68.42},
                    {"species": "Peganum harmala", "family": "Nitrariaceae", "year": 2025, "decimalLatitude": 39.95, "decimalLongitude": 68.41},
                ],
            })
        if "my-api.plantnet.org" in url:
            return httpx.Response(200, json={
                "remainingIdentificationRequests": 499,
                "results": [
                    {
                        "score": 0.87,
                        "species": {
                            "scientificNameWithoutAuthor": "Peganum harmala",
                            "commonNames": ["Harmal", "Isiriq"],
                            "family": {"scientificNameWithoutAuthor": "Nitrariaceae"},
                        },
                    }
                ],
            })
        if "identity.dataspace.copernicus.eu" in url:
            return httpx.Response(200, json={"access_token": "cdse-test-token"})
        if "sh.dataspace.copernicus.eu" in url:
            return httpx.Response(200, json={
                "data": [{
                    "outputs": {
                        "ndvi": {"bands": {"B0": {"stats": {"mean": 0.44}}}},
                        "ndwi": {"bands": {"B0": {"stats": {"mean": -0.18}}}},
                        "ndmi": {"bands": {"B0": {"stats": {"mean": 0.12}}}},
                    }
                }]
            })
        return httpx.Response(404)

    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(open_science.httpx, "AsyncClient", lambda **kw: real_async_client(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setattr(sentinel.httpx, "AsyncClient", lambda **kw: real_async_client(transport=httpx.MockTransport(handler), **kw))

    c = _client()
    r_fx = c.get("/api/fx/cbu?force=true")
    assert r_fx.status_code == 200
    assert r_fx.json()["live"] is True
    assert r_fx.json()["usd_uzs"] == 12890.5

    r_soil = c.get("/api/pastures/zaamin_alpine/soilgrids?force=true")
    assert r_soil.status_code == 200
    sd = r_soil.json()
    assert sd["live"] is True
    assert sd["soil_ph"] == 7.8
    assert sd["soc_g_kg"] == 14.5
    assert sd["nitrogen_g_kg"] == 1.3

    r_flow = c.get("/api/pastures/khorezm_tugai/river-discharge?force=true")
    assert r_flow.status_code == 200
    fd = r_flow.json()
    assert fd["live"] is True
    assert fd["current_m3s"] == 145.2
    assert fd["status"] == "flood_watch"

    r_flora = c.get("/api/pastures/zaamin_alpine/flora?force=true")
    assert r_flora.status_code == 200
    fl = r_flora.json()
    assert fl["live"] is True
    assert fl["total_gbif_records"] == 42
    assert any(s["toxic_watch"] for s in fl["species"])

    r_cat = c.get("/api/admin/free-apis")
    assert r_cat.status_code == 200
    cat = r_cat.json()
    assert cat["paid_apis_count"] == 0
    assert cat["zero_key_count"] >= 9
    assert cat["free_key_configured_count"] >= 2

    r_cdse = c.post("/api/admin/free-apis/test-copernicus")
    assert r_cdse.status_code == 200
    assert r_cdse.json()["token_ok"] is True
    assert r_cdse.json()["sample_indices"] == {"ndvi": 0.44, "ndwi": -0.18, "ndmi": 0.12}

    async def _run_pn():
        res = await open_science.identify_plantnet_species(TINY_PNG_B64, "image/png")
        assert res["configured"] is True
        assert res["used"] is True
        assert res["matches"][0]["scientific_name"] == "Peganum harmala"
        assert res["matches"][0]["toxic_watch"] is True

    asyncio.run(_run_pn())
