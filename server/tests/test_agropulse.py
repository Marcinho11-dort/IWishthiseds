"""End-to-end backend tests for AgroPulse Uzbekistan."""
from __future__ import annotations

import json
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.pasture import init_store


@pytest.fixture()
def client():
    init_store()
    with TestClient(app) as c:
        yield c


def test_health_and_national_dataset(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["app"] == "AgroPulse Uzbekistan"
    assert body["pasture_count"] == 24
    assert body["dataset_status"] == "demo"


def test_github_pages_origin_is_allowed_by_cors(client: TestClient):
    r = client.options(
        "/api/pastures?month=4",
        headers={
            "Origin": "https://marcinho11-dort.github.io",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "https://marcinho11-dort.github.io"


def test_pastures_and_geojson_geometry(client: TestClient):
    r = client.get("/api/pastures?month=4")
    assert r.status_code == 200
    data = r.json()
    assert len(data["pastures"]) == 24
    assert len(data["country"]["border_rings"]) >= 5
    assert max(map(len, data["country"]["border_rings"])) > 1000
    assert data["month_label"] == "May"
    assert all(p.get("panorama", "").startswith("/panoramas/") for p in data["pastures"])

    geo = client.get("/api/pastures/geo?month=4").json()
    border = geo["country_border"]["features"][0]["geometry"]
    assert border["type"] == "MultiLineString"
    assert len(border["coordinates"]) >= 5
    assert len(geo["pastures"]["features"]) == 24
    assert len(geo["paddocks"]["features"]) == 90
    assert len(geo["waters"]["features"]) == 48
    assert len(geo["rotation_routes"]["features"]) == 24


def test_carrying_capacity_simulation_and_overgrazing_alert(client: TestClient):
    low = client.post("/api/pastures/simulate", json={
        "pasture_id": "zaamin_alpine",
        "livestock_type": "sheep_goat",
        "head_count": 300,
        "month_index": 4,
    }).json()
    assert low["ok"] is True
    assert low["total_sustainable_days"] > 60
    assert len(low["rotation_schedule"]) == 4

    high = client.post("/api/pastures/simulate", json={
        "pasture_id": "central_kyzylkum",
        "livestock_type": "cattle",
        "head_count": 4500,
        "month_index": 7,
    }).json()
    assert high["ok"] is True
    assert high["risk_level"] == "overgrazing_alert"


def test_compare_and_ranking(client: TestClient):
    cmp_r = client.get("/api/pastures/compare?a=zaamin_alpine&b=central_kyzylkum&month=4").json()
    assert cmp_r["ok"] is True
    assert cmp_r["ndvi_diff"] > 0
    assert cmp_r["healthier_pasture"] == "Zaamin Sub-Alpine Yaylov"

    rk = client.get("/api/pastures/ranking?metric=ndvi&order=best&month=4&limit=3").json()
    assert len(rk["ranked"]) == 3
    assert rk["ranked"][0]["ndvi"] >= rk["ranked"][1]["ndvi"]


def test_live_soil_weather_endpoint(client: TestClient):
    r = client.get("/api/pastures/zaamin_alpine/soil-weather")
    assert r.status_code == 200
    body = r.json()
    assert body["pasture_id"] == "zaamin_alpine"
    # Either Open-Meteo succeeds online or returns honest unreachable fallback
    if body["ok"]:
        assert body["live"] is True
        assert body["soil_moisture_0_7cm_m3"] is not None
        assert len(body["series"]) >= 5
    else:
        assert body["live"] is False


def test_hackathon_geojson_upload_and_reset(client: TestClient):
    geojson_sample = json.dumps({
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"id": "official_1", "name": "Bukhara Test Sector", "province": "Bukhara", "ndvi": 0.62, "area_ha": 1800},
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[[64.35, 39.75], [64.45, 39.75], [64.45, 39.85], [64.35, 39.85], [64.35, 39.75]]],
                },
            }
        ],
    })
    up = client.post("/api/ingest/upload", json={"filename": "official.geojson", "content": geojson_sample}).json()
    assert up["ok"] is True
    assert up["status"] == "real"
    assert up["pasture_count"] == 1

    rst = client.post("/api/ingest/reset").json()
    assert rst["ok"] is True
    assert rst["pasture_count"] == 24


def test_economics_and_field_waypoints(client: TestClient):
    econ = client.post("/api/pastures/economics", json={
        "pasture_id": "zaamin_alpine",
        "livestock_type": "cattle",
        "head_count": 400,
        "month_index": 4,
        "hay_price_usd_ton": 150.0,
    }).json()
    assert econ["ok"] is True
    assert econ["monthly_hay_saved_usd"] > 0
    assert econ["monthly_hay_saved_uzs"] > 0

    fw = client.get("/api/pastures/zaamin_alpine/field-waypoints?month=4").json()
    assert fw["ok"] is True
    assert len(fw["waypoints"]) >= 4
    assert all("bearing_deg" in wp and "next_id" in wp for wp in fw["waypoints"])


def test_lab_action_validation_and_mock_plan(client: TestClient):
    from app.actions import validate
    from app.llm import _mock
    from app.pasture import store

    nav_res = validate("navigate", {"route": "lab"}, store.active, {})
    assert nav_res["ok"] is True
    assert nav_res["args"]["path"] == "/lab"

    lab_res = validate("openLabScene", {"scene": "soil", "pasture": "kyzylkum"}, store.active, {})
    assert lab_res["ok"] is True
    assert lab_res["args"]["pasture"] == "central_kyzylkum"
    assert lab_res["args"]["scene"] == "soil"

    planned = _mock._plan("show 3d soil and roots in kyzylkum", {})
    assert planned == [("openLabScene", {"scene": "soil", "pasture": "central_kyzylkum"})]


def test_science_profile_and_gemini_llm_contract(client: TestClient, monkeypatch):
    import asyncio
    import httpx
    from app import config
    from app.llm import GeminiLLM, LLMError

    prof = client.get("/api/pastures/zaamin_alpine/science-profile?month=4").json()
    assert prof["ok"] is True
    assert len(prof["monthly_biomass"]) == 12
    assert len(prof["grazing_regimes"]) == 4
    assert prof["soil_horizon"]["wilting_point_m3"] == 0.11

    seen_keys: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_keys.append(request.headers.get("x-goog-api-key", ""))
        if len(seen_keys) == 1:
            return httpx.Response(429, headers={"Retry-After": "2"}, json={"error": {"message": "rate_limited"}})
        return httpx.Response(
            200,
            json={
                "status": "completed",
                "steps": [{"type": "model_output", "content": [{"type": "text", "text": "Gemini contract ok."}]}],
                "usage": {"total_input_tokens": 10, "total_output_tokens": 5},
            },
        )

    monkeypatch.setattr(config.cfg, "GEMINI_API_KEY", "dummy-gemini-test-key")
    llm = GeminiLLM(transport=httpx.MockTransport(handler))
    try:
        asyncio.run(llm.complete([{"role": "user", "content": "hi"}], []))
        raise AssertionError("Expected rate limit error")
    except LLMError as exc:
        assert exc.code == "gemini_rate_limited"
        assert exc.retry_after == 2.0

    resp = asyncio.run(llm.complete([{"role": "user", "content": "hi"}], []))
    assert resp.content == "Gemini contract ok."
    assert resp.provider == "gemini"
    assert len(seen_keys) == 2
    assert seen_keys[0] == "dummy-gemini-test-key"


def test_v5_innovation_endpoints_and_persona_sanitizer(client: TestClient, monkeypatch):
    from app import config, innovation

    # Ensure persona sanitizer strips underlying model names strictly
    cleaned = innovation._sanitize_persona("Hello, I am Gemini 3.5 Flash Lite powered by Google AI and Agnes-3.0.")
    assert "gemini" not in cleaned.lower()
    assert "agnes" not in cleaned.lower()
    assert "AgroPulse AI" in cleaned

    # 1. Verra VM0032 Carbon Credits
    carb = client.post("/api/innovation/carbon", json={
        "pasture_id": "zaamin_alpine", "area_ha": 1200, "years": 10, "carbon_price_usd": 25, "management": "saxaul_silvopasture"
    }).json()
    assert carb["ok"] is True
    assert carb["total_vcu_tco2e"] > 1000
    assert len(carb["trajectory"]) == 10
    assert carb["net_revenue_usd"] > 0

    # 2. Uzbekistan IBLI Drought Insurance (with severe shock triggering payout)
    ins = client.post("/api/innovation/insurance", json={
        "pasture_id": "central_kyzylkum", "livestock_type": "sheep_goat", "head_count": 400,
        "strike_drop_pct": 20, "simulated_drought_shock_pct": 35
    }).json()
    assert ins["ok"] is True
    assert ins["trigger_status"] == "PAYOUT_TRIGGERED"
    assert ins["automatic_payout_usd"] > 0
    assert ins["emergency_hay_tonnes"] > 0

    # 3. Herd Nutrition, Ration & Methane Lab
    rat = client.post("/api/innovation/ration", json={
        "pasture_id": "central_kyzylkum", "ewes": 250, "lambs": 100, "cattle": 20, "month_index": 7
    }).json()
    assert rat["ok"] is True
    assert len(rat["supplements"]) == 4
    assert rat["methane"]["intensity_reduction_pct"] >= 11.0

    # 4. Dust Storm Radar + Saxaul/Izen Restoration
    dust = client.get("/api/innovation/dust-restoration/central_kyzylkum?degraded_ha=200").json()
    assert dust["ok"] is True
    assert len(dust["restoration"]["seed_mix"]) == 4
    assert len(dust["restoration"]["recovery_curve"]) == 5

    # 5. Vision Doctor requires configured Gemini key (returns 503 with CV metrics, never fabricated diagnosis)
    monkeypatch.setattr(config.cfg, "GEMINI_API_KEY", "")
    vis_resp = client.post("/api/vision/analyze", json={
        "pasture_id": "zaamin_alpine",
        "image_b64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "cv_metrics": {"exg_mean": 0.24, "vari_mean": 0.16, "gli_mean": 0.19, "green_cover_pct": 64, "dry_litter_pct": 18, "bare_soil_pct": 16, "salinity_crust_pct": 2},
    })
    assert vis_resp.status_code == 503
    vis = vis_resp.json()
    assert vis["ok"] is False
    assert vis["error"] == "gemini_not_configured"
    assert vis["cv_metrics"]["green_cover_pct"] == 64

    # 6. THI Heat Stress & 7-Day GDD Grass Regrowth Forecaster
    thi = client.get("/api/innovation/thi-gdd/central_kyzylkum").json()
    assert thi["ok"] is True
    assert len(thi["hourly_thi"]) >= 6
    assert len(thi["daily_gdd"]) == 7
    assert thi["daily_grass_growth_kg_ha_day"] > 0

    # 7. Seasonal cap guarantees realistic <= 120-day rotational pass (no 7,178-day artifact)
    sim = client.post("/api/pastures/simulate", json={
        "pasture_id": "zaamin_alpine", "livestock_type": "sheep_goat", "head_count": 350, "month_index": 4
    }).json()
    assert sim["total_sustainable_days"] <= 120

    # 8. V8 Wildfire & Dry-Fuel Early Warning Radar + Offline GSM SMS/USSD Gateway
    wf = client.get("/api/innovation/wildfire/central_kyzylkum").json()
    assert wf["ok"] is True
    assert wf["peak_72h_fwi"] > 0
    assert len(wf["series_72h"]) >= 12

    ussd = client.post("/api/innovation/ussd-sms", json={"text": "*777#"}).json()
    assert ussd["ok"] is True and "AgroPulse" in ussd["reply"]
    sms = client.post("/api/innovation/ussd-sms", json={"text": "ZOMIN 350 QOY"}).json()
    assert sms["ok"] is True and sms["chars"] <= 160 and "Zaamin" in sms["reply"] or "ZOMIN" in sms["reply"].upper() or "AGROPULSE" in sms["reply"]


@pytest.mark.parametrize(("live", "count", "expected"), [(True, 0, 0), (True, 7, 7), (False, 0, None)])
def test_tour_reports_observed_firms_count(client, monkeypatch, live, count, expected):
    from app import main

    async def firms():
        return {"firms_live": live, "count": count}

    monkeypatch.setattr(main.innovation, "fetch_firms_uzbekistan", firms)
    monkeypatch.setattr(main.tts_cache, "get_with_mime", lambda _key: (b"cached audio", "audio/wav"))
    response = client.post("/api/tour/prepare", json={"lines": {"map_sat": "NASA FIRMS: {firms}."}})
    assert response.status_code == 200
    result = response.json()
    assert result["live_stats"]["firms_count"] == expected
    label = str(expected) if expected is not None else "unavailable"
    assert label in result["lines"]["map_sat"]
