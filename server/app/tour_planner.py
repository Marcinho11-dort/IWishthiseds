"""Autonomous AI Tour Planner for NURA (`POST /api/tour/plan`).

Generates fresh, non-repetitive, ultra-concise 5-stop itineraries highlighting core
AgroPulse Uzbekistan features and real verified DOM selectors across languages.
"""
from __future__ import annotations

import asyncio
import json
import random
import re
from typing import Any

from .llm import build_llm
from .pasture import store

# Verified DOM anchors matched directly to active React components & AppSidebar testids.
SITE_MODULES: dict[str, dict[str, Any]] = {
    "/": {
        "name": {"en": "National Overview", "uz": "Milliy ko‘rinish", "ru": "Национальный обзор"},
        "nav_testid": "nav-home",
        "target_selector": '[data-testid="home-kpi-ledger"], [data-testid="home-page"]',
        "secondary_selector": '[data-testid="hero-satellite-3d"], [data-testid="home-pastoralist-questions"]',
        "action_types": ["scroll_inspect", "click_tile"],
    },
    "/conditions": {
        "name": {"en": "Pasture Conditions", "uz": "Yaylov holati", "ru": "Состояние пастбищ"},
        "nav_testid": "nav-conditions",
        "target_selector": '.condition-table tbody tr[data-selected="true"], .condition-table tbody tr:first-child, .condition-table',
        "secondary_selector": ".condition-notebook",
        "action_types": ["select_row", "scroll_inspect"],
    },
    "/planner": {
        "name": {"en": "Grazing Planner", "uz": "O‘tlatish rejasi", "ru": "План выпаса"},
        "nav_testid": "nav-planner",
        "target_selector": '[data-testid="planner-head-slider"]',
        "secondary_selector": '[data-testid="planner-comparison"], [data-testid="planner-schedule"]',
        "action_types": ["slide_herd", "scroll_inspect"],
    },
    "/compare": {
        "name": {"en": "Zone Comparison", "uz": "Hududlarni taqqoslash", "ru": "Сравнение пастбищ"},
        "nav_testid": "nav-compare",
        "target_selector": '[data-testid="compare-cards"], [data-testid="compare-page"]',
        "secondary_selector": '[data-testid="compare-page"] table',
        "action_types": ["click_compare", "scroll_inspect"],
    },
    "/map": {
        "name": {"en": "3D Pasture Atlas", "uz": "3D Yaylov xaritasi", "ru": "3D Атлас пастбищ"},
        "nav_testid": "nav-map",
        "target_selector": '.pasture-panel, [data-testid="pasture-map"]',
        "secondary_selector": '[data-testid="map-metric-elevation"], [data-testid="btn-map-layers-box"]',
        "action_types": ["toggle_map_layer", "focus_zone", "scroll_inspect"],
    },
    "/field": {
        "name": {"en": "Field 360° Walk", "uz": "360° Dala ko‘rigi", "ru": "Полевой обзор 360°"},
        "nav_testid": "nav-field",
        "target_selector": '.field-hud-left, [data-testid="field-360-page"]',
        "secondary_selector": '[data-testid="btn-step-forward"], [data-testid="btn-engine-terrain3d"]',
        "action_types": ["step_360", "scroll_inspect"],
    },
    "/vision": {
        "name": {"en": "Vision AI Diagnostics", "uz": "Vision AI tahlili", "ru": "Vision ИИ диагностика"},
        "nav_testid": "nav-vision",
        "target_selector": '[data-testid="vision-run-btn"], [data-testid="vision-visual-stage"]',
        "secondary_selector": '[data-testid="vision-visual-stage"]',
        "action_types": ["vision_scan", "scroll_inspect"],
    },
    "/hub": {
        "name": {"en": "Climate & Herd Hub", "uz": "Iqlim va Poda markazi", "ru": "Центр климата и стада"},
        "nav_testid": "nav-hub",
        "target_selector": '[data-testid="innovation-hub-page"] .segmented, [data-testid="innovation-hub-page"]',
        "secondary_selector": '[data-testid="hub-panel-vf"], [data-testid="hub-panel-fire"], [data-testid="innovation-hub-page"]',
        "action_types": ["switch_hub_tab", "scroll_inspect"],
    },
    "/lab": {
        "name": {"en": "3D Soil & Satellite Lab", "uz": "3D Tuproq va Sun’iy yo‘ldosh", "ru": "3D Лаборатория почвы"},
        "nav_testid": "nav-lab",
        "target_selector": '[data-testid="lab-canvas-stage"], [data-testid="lab-3d-page"]',
        "secondary_selector": '[data-testid="lab-science-deck"]',
        "action_types": ["lab_inspect", "scroll_inspect"],
    },
    "/sources": {
        "name": {"en": "Data & Sources", "uz": "Manbalar va Yuklash", "ru": "Источники данных"},
        "nav_testid": "nav-sources",
        "target_selector": '[data-testid="sources-uploader"], [data-testid="sources-catalog"], [data-testid="sources-page"]',
        "secondary_selector": '[data-testid="sources-catalog"]',
        "action_types": ["scroll_inspect"],
    },
    "/about": {
        "name": {"en": "Methodology & Science", "uz": "Tizim va Formula", "ru": "Методика и формулы"},
        "nav_testid": "nav-about",
        "target_selector": '[data-testid="about-formulas"], [data-testid="about-page"]',
        "secondary_selector": '[data-testid="about-ai-status"]',
        "action_types": ["scroll_inspect"],
    },
    "/settings": {
        "name": {"en": "Settings & Voices", "uz": "Sozlamalar va Ovoz", "ru": "Настройки и голос"},
        "nav_testid": "nav-settings",
        "target_selector": '[data-testid="settings-tts-switcher"], [data-testid="settings-card-lang"], [data-testid="settings-page"]',
        "secondary_selector": '[data-testid="settings-card-ai"]',
        "action_types": ["scroll_inspect"],
    },
}

PROOF_TARGETS: dict[str, dict[str, str]] = {
    "map_elevation": {
        "route": "/map",
        "target": '[data-testid="map-metric-elevation"], .pasture-panel',
        "secondary": '[data-testid="pasture-map"]',
    },
    "map_water": {
        "route": "/map",
        "target": '[data-testid="panel-water-status"], [data-testid="map-metric-water"]',
        "secondary": '[data-testid="pasture-map"]',
    },
    "map_ndvi": {
        "route": "/map",
        "target": '[data-testid="map-metric-ndvi"], .pasture-panel',
        "secondary": '[data-testid="pasture-map"]',
    },
    "map_firms": {
        "route": "/map",
        "target": '[data-testid="btn-toggle-firms"], [data-testid="btn-map-layers-box"]',
        "secondary": '[data-testid="pasture-map"]',
    },
    "map_migration": {
        "route": "/map",
        "target": '[data-testid="migration-router-card"], [data-testid="pasture-map"]',
        "secondary": '[data-testid="pasture-map"]',
    },
    "map_overview": {
        "route": "/map",
        "target": '.pasture-panel, [data-testid="pasture-map"]',
        "secondary": '[data-testid="map-metric-ndvi"]',
    },
    "conditions_table": {
        "route": "/conditions",
        "target": '.condition-table tbody tr[data-selected="true"], .condition-table tbody tr:first-child, .condition-table',
        "secondary": ".condition-notebook",
    },
    "conditions_notebook": {
        "route": "/conditions",
        "target": ".condition-notebook",
        "secondary": ".condition-table",
    },
    "planner_slider": {
        "route": "/planner",
        "target": '[data-testid="planner-head-slider"]',
        "secondary": '[data-testid="planner-schedule"], [data-testid="planner-comparison"]',
    },
    "planner_schedule": {
        "route": "/planner",
        "target": '[data-testid="planner-schedule"], [data-testid="planner-comparison"]',
        "secondary": '[data-testid="planner-head-slider"]',
    },
    "compare_cards": {
        "route": "/compare",
        "target": '[data-testid="compare-cards"], [data-testid="compare-page"]',
        "secondary": '[data-testid="compare-cards"]',
    },
    "vision_stage": {
        "route": "/vision",
        "target": '[data-testid="vision-visual-stage"], [data-testid="vision-run-btn"]',
        "secondary": '[data-testid="vision-doctor-page"]',
    },
    "field_hud": {
        "route": "/field",
        "target": '.field-hud-left, [data-testid="field-360-page"]',
        "secondary": '[data-testid="btn-step-forward"]',
    },
    "hub_panel": {
        "route": "/hub",
        "target": '[data-testid="innovation-hub-page"] .segmented, [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="innovation-hub-page"]',
    },
    "hub_vf": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-vf"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_fire": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-fire"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_timemachine": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-timemachine"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_offline": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-offline"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="ussd-lcd-screen"]',
    },
    "hub_roi": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-roi"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_carbon": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-carbon"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_insurance": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-insurance"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_nutrition": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-nutrition"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_dust": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-dust"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="hub-tabs"]',
    },
    "hub_alerts": {
        "route": "/hub",
        "target": '[data-testid="hub-panel-alerts"], [data-testid="innovation-hub-page"]',
        "secondary": '[data-testid="btn-send-telegram"]',
    },
    "hub_data": {
        "route": "/hub",
        "target": '[data-testid="btn-hub-select-file"], [data-testid="hub-tabs"]',
        "secondary": '[data-testid="innovation-hub-page"]',
    },
    "lab_canvas": {
        "route": "/lab",
        "target": '[data-testid="lab-canvas-stage"], [data-testid="lab-3d-page"]',
        "secondary": '[data-testid="lab-science-deck"]',
    },
    "home_kpi": {
        "route": "/",
        "target": '[data-testid="home-kpi-ledger"], [data-testid="home-page"]',
        "secondary": '[data-testid="hero-satellite-3d"]',
    },
    "sources_page": {
        "route": "/sources",
        "target": '[data-testid="sources-page"]',
        "secondary": '[data-testid="sources-uploader"]',
    },
    "sources_catalog": {
        "route": "/sources",
        "target": '[data-testid="sources-catalog"], [data-testid="sources-page"]',
        "secondary": '[data-testid="sources-uploader"]',
    },
    "sources_uploader": {
        "route": "/sources",
        "target": '[data-testid="sources-uploader"], [data-testid="sources-page"]',
        "secondary": '[data-testid="sources-catalog"]',
    },
    "about_formulas": {
        "route": "/about",
        "target": '[data-testid="about-formulas"], [data-testid="about-page"]',
        "secondary": '[data-testid="about-ai-status"]',
    },
    "about_status": {
        "route": "/about",
        "target": '[data-testid="about-ai-status"], [data-testid="about-page"]',
        "secondary": '[data-testid="about-formulas"]',
    },
    "settings_lang": {
        "route": "/settings",
        "target": '[data-testid="settings-card-lang"], [data-testid="settings-page"]',
        "secondary": '[data-testid="settings-actions"]',
    },
    "settings_graphics": {
        "route": "/settings",
        "target": '[data-testid="settings-card-graphics"], [data-testid="settings-page"]',
        "secondary": '[data-testid="toggle-nura-lowpower"]',
    },
    "settings_ai": {
        "route": "/settings",
        "target": '[data-testid="settings-card-ai"], [data-testid="settings-page"]',
        "secondary": '[data-testid="toggle-nura-sfx"]',
    },
    "settings_offline": {
        "route": "/settings",
        "target": '[data-testid="settings-card-offline"], [data-testid="settings-page"]',
        "secondary": '[data-testid="btn-precache-offline"]',
    },
    "settings_voice": {
        "route": "/settings",
        "target": '[data-testid="settings-tts-switcher"], [data-testid="settings-page"]',
        "secondary": '[data-testid="btn-test-tts-voice"]',
    },
    "settings_actions": {
        "route": "/settings",
        "target": '[data-testid="settings-actions"], [data-testid="settings-page"]',
        "secondary": '[data-testid="settings-card-lang"]',
    },
}

DEFAULT_ENDINGS: dict[str, tuple[str, str]] = {
    "uz": (
        "Savolingiz bormi? Pastga yozing — sahifani ochib, ko‘rsatib isbotlab beraman!",
        "Yordam berganimdan xursandman! Yana kerak bo‘lsam, burchakda kutaman.",
    ),
    "ru": (
        "Есть вопросы по сайту? Напишите ниже — открою страницу и покажу всё наглядно!",
        "Рада помочь! Если понадоблюсь, я всегда на связи в углу экрана.",
    ),
    "en": (
        "Have any questions? Ask below and I will open the exact page to show and prove it!",
        "Glad to guide you! I will wait in the corner whenever you need me.",
    ),
}

VALID_EMOTIONS = {"happy", "pointing", "thinking", "talking"}


def _telemetry_digest() -> dict[str, Any]:
    """Compute true baseline vegetation, elevation, dry-water, and July-drop extremes across all 24 zones."""
    pastures = store.active.pastures
    if not pastures:
        return {
            "count": 24,
            "drop_id": "nuratau_piedmont",
            "drop_name": "Nuratau Piedmont Steppe",
            "lush_id": "boysun_mountains",
            "lush_name": "Boysun Mountain Meadow",
            "arid_id": "aralkum_saxaul",
            "arid_name": "Aralkum Saxaul Restoration Belt",
            "max_elev_id": "chimgan_bostanliq",
            "max_elev_name": "Chimgan–Bostanliq Alpine Meadow",
            "max_elev_m": 2180,
            "min_elev_id": "aralkum_saxaul",
            "min_elev_name": "Aralkum Saxaul Restoration Belt",
            "min_elev_m": 62,
            "dry_water_ids": ["aidar_arnasay", "guzor_steppe", "aralkum_saxaul"],
        }

    eff_m = store.active.clamp_month(store.active.default_month_index)
    snaps = [store.active.pasture_snapshot(p["id"], eff_m) for p in pastures]
    by_ndvi = sorted(snaps, key=lambda z: float(z["ndvi"]), reverse=True)
    by_elev = sorted(snaps, key=lambda z: float(z["elevation_m"]), reverse=True)
    lush = by_ndvi[0]
    arid = by_ndvi[-1]
    max_elev = by_elev[0]
    min_elev = by_elev[-1]

    best_drop = next((z for z in snaps if z["pasture_id"] == "nuratau_piedmont"), snaps[0])
    best_delta = 0.0
    for p in pastures:
        curve = p.get("ndvi_by_month")
        if isinstance(curve, list) and len(curve) > 6:
            delta = float(curve[6]) - float(curve[5])
            if delta < best_delta:
                best_delta = delta
                best_drop = store.active.pasture_snapshot(p["id"], 6)

    dry_water_ids = [
        z["pasture_id"]
        for z in snaps
        if z.get("water_availability_status") != "available"
    ]
    return {
        "count": len(pastures),
        "drop_id": best_drop["pasture_id"],
        "drop_name": best_drop["name"],
        "lush_id": lush["pasture_id"],
        "lush_name": lush["name"],
        "lush_ndvi": float(lush["ndvi"]),
        "arid_id": arid["pasture_id"],
        "arid_name": arid["name"],
        "arid_ndvi": float(arid["ndvi"]),
        "max_elev_id": max_elev["pasture_id"],
        "max_elev_name": max_elev["name"],
        "max_elev_m": int(round(float(max_elev["elevation_m"]))),
        "min_elev_id": min_elev["pasture_id"],
        "min_elev_name": min_elev["name"],
        "min_elev_m": int(round(float(min_elev["elevation_m"]))),
        "dry_water_ids": dry_water_ids,
    }


def _scrub_settings_vendor_terms(text: str) -> str:
    """Keep /settings copy 100% user-friendly with zero vendor or model names."""
    out = re.sub(r"\b(?:Microsoft Edge|Edge Neural|Fish Audio|Muxlisa|Gemini)\b", "neural ovoz", text, flags=re.I)
    out = re.sub(r"\bLeyla\b", "Emma", out, flags=re.I)
    return re.sub(r"\s+", " ", out).strip()


def _is_factually_sane(speech: str, _digest: dict[str, Any] | None = None) -> bool:
    """Reject blatantly inverted facts (e.g., praising arid Ustyurt/Aralkum/Kyzylkum as healthiest)."""
    low = (speech or "").lower()
    mentions_arid = any(k in low for k in ("ustyurt", "muynak", "mo'ynoq", "mo‘ynoq", "aralkum", "orolqum", "kyzylkum", "qizilqum", "устюрт", "аралкум", "кызылкум"))
    praise_lush = any(k in low for k in ("sog'lom", "sog‘lom", "eng yaxshi", "eng yashil", "healthiest", "most lush", "lush ", "самое здоров", "самый зелен"))
    contrast_dry = any(k in low for k in ("quruq", "qurg", "arid", "dry", "lowest", "zaif", "tushgan", "pasay", "сух", "низк", "нехва", "degrad", "muammo", "kun", "day"))
    if mentions_arid and praise_lush and not contrast_dry:
        return False
    return True


def _short_speech(text: str, max_words: int = 24) -> str:
    clean = re.sub(r"[*_`#]+", "", str(text or "")).strip()
    clean = re.sub(r"\s+", " ", clean)
    words = clean.split(" ")
    if len(words) > max_words:
        trimmed = " ".join(words[:max_words]).rstrip(",;:-")
        if not trimmed.endswith((".", "!", "?")):
            trimmed += "."
        return trimmed
    return clean


def _sanitize_stop(raw: dict[str, Any], idx: int, lang: str, digest: dict[str, Any]) -> dict[str, Any] | None:
    route = str(raw.get("route") or "").strip()
    if route not in SITE_MODULES:
        return None
    meta = SITE_MODULES[route]
    pid = str(raw.get("pasture_id") or "").strip()
    if pid not in store.active.by_id:
        pid = digest["drop_id"] if route in ("/conditions", "/planner") else digest["lush_id"]
    try:
        month_idx = max(0, min(11, int(raw.get("month_index", 6))))
    except (TypeError, ValueError):
        month_idx = 6
    try:
        heads = max(50, min(5000, int(raw.get("head_count", 350))))
    except (TypeError, ValueError):
        heads = 350
    action_type = str(raw.get("action_type") or "").strip()
    if action_type not in meta["action_types"]:
        action_type = meta["action_types"][0]
    emotion = str(raw.get("emotion") or "pointing").strip()
    if emotion not in VALID_EMOTIONS:
        emotion = "pointing"
    title = str(raw.get("title") or meta["name"].get(lang, meta["name"]["en"])).strip()[:64]
    speech = _short_speech(str(raw.get("speech") or ""))
    if len(speech) < 10:
        return None
    return {
        "id": f"stop_{idx}_{route.strip('/') or 'home'}",
        "route": route,
        "nav_testid": meta["nav_testid"],
        "target_selector": meta["target_selector"],
        "secondary_selector": meta["secondary_selector"],
        "action_type": action_type,
        "emotion": emotion,
        "pasture_id": pid,
        "month_index": month_idx,
        "head_count": heads,
        "title": title,
        "speech": speech,
    }


def _extract_json_block(text: str) -> dict[str, Any] | None:
    s = (text or "").strip()
    fenced = re.search(r"```(?:json)?\s*(\{[\s\S]*\})\s*```", s)
    if fenced:
        s = fenced.group(1)
    else:
        brace = re.search(r"\{[\s\S]*\}", s)
        if brace:
            s = brace.group(0)
    try:
        parsed = json.loads(s)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def build_dynamic_fallback_plan(
    lang: str,
    seed: int,
    recent_routes: list[str] | None = None,
) -> dict[str, Any]:
    """Fresh, seed-randomized multi-itinerary fallback covering core features in short clear speech."""
    l = lang if lang in ("uz", "ru", "en") else "en"
    digest = _telemetry_digest()
    rng = random.Random(seed)
    recent = list(recent_routes or [])

    itineraries: list[list[str]] = [
        ["/", "/conditions", "/planner", "/compare", "/map", "/field", "/vision", "/hub", "/lab", "/sources", "/settings"],
        ["/", "/map", "/conditions", "/planner", "/compare", "/vision", "/field", "/lab", "/hub", "/sources", "/settings"],
        ["/", "/conditions", "/compare", "/planner", "/field", "/map", "/hub", "/vision", "/lab", "/sources", "/settings"],
    ]
    # Vary middle sequences while always starting warmly at '/' and ending with user controls '/sources' -> '/settings'
    candidates = [seq for seq in itineraries if seq != recent[: len(seq)]]
    chosen_routes = list(rng.choice(candidates or itineraries))
    if len(chosen_routes) >= 9 and rng.random() > 0.45:
        middle = chosen_routes[2:7]
        rng.shuffle(middle)
        chosen_routes = [chosen_routes[0], chosen_routes[1], *middle, *chosen_routes[7:]]

    focus_zone = rng.choice([digest["drop_id"], digest["lush_id"], digest["arid_id"]])
    zone_name = store.active.by_id.get(focus_zone, {}).get("name", digest["drop_name"])
    alt_zone = digest["lush_name"] if focus_zone != digest["lush_id"] else digest["arid_name"]
    herd_pick = rng.choice([350, 450, 600])
    month_pick = rng.choice([4, 6, 7])

    bank: dict[str, list[dict[str, str]]] = {
        "/": [
            {
                "title": "Milliy yaylov balansi" if l == "uz" else "Нац. баланс пастбищ" if l == "ru" else "National Overview",
                "speech": (
                    f"Salom, men NURA! Bu yerda O‘zbekistonning {digest['count']} ta yaylov zonasi holati jamlangan."
                    if l == "uz"
                    else f"Привет, я NURA! Здесь собрано состояние корма и воды по {digest['count']} зонам страны."
                    if l == "ru"
                    else f"Hi, I am NURA! Here you see live forage and water status across {digest['count']} Uzbekistan zones."
                ),
            },
            {
                "title": "Sun’iy yo‘ldosh nazorati" if l == "uz" else "Спутниковый обзор" if l == "ru" else "Satellite Command Center",
                "speech": (
                    f"Asosiy ko‘rsatkichlarni ochyapman: {alt_zone} va boshqa hududlar kunlik yangilanadi."
                    if l == "uz"
                    else f"Показываю главную панель: сводка кормов, сухих зон и быстрый переход к решениям."
                    if l == "ru"
                    else "Here is our main command ledger tracking forage balance, drought hotspots, and fast herd actions."
                ),
            },
        ],
        "/conditions": [
            {
                "title": "Yaylov holati reytingi" if l == "uz" else "Рейтинг состояния" if l == "ru" else "Priority Check Queue",
                "speech": (
                    f"Yaylov holatida eng keskin pasayish bergan {digest['drop_name']} va suv holati ko‘rinadi."
                    if l == "uz"
                    else f"В рейтинге видно, где быстрее сохнет трава — например {digest['drop_name']}, и статус воды."
                    if l == "ru"
                    else f"Here on Conditions, zones with steep greenness drops like {digest['drop_name']} surface first for field checks."
                ),
            },
            {
                "title": "Yem va suv tekshiruvi" if l == "uz" else "Проверка корма и воды" if l == "ru" else "Forage & Water Check",
                "speech": (
                    "Keling jadvalni ko‘ramiz: qaysi yaylovga birinchi borish va suv manbasini tekshirish aniq ko‘rsatilgan."
                    if l == "uz"
                    else "Таблица сразу выделяет проблемные участки и реальное наличие питьевой воды рядом."
                    if l == "ru"
                    else "Notice how this priority board flags stressed steppes alongside verified drinking-water availability."
                ),
            },
        ],
        "/planner": [
            {
                "title": "Poda va o‘tlatish rejasi" if l == "uz" else "Расчёт пастьбы" if l == "ru" else "Rotation & Feed Planner",
                "speech": (
                    f"O‘tlatish rejasida podani {herd_pick} boshga o‘zgartirib, yem necha to‘liq kunga yetishini hisoblaymiz."
                    if l == "uz"
                    else f"В планировщике меняем стадо на {herd_pick} голов и сразу видим точный запас дней."
                    if l == "ru"
                    else f"On the Planner, sliding the herd to {herd_pick} head calculates exact grazing days and paddock rotation."
                ),
            },
            {
                "title": "Ko‘chish kunini aniqlash" if l == "uz" else "Срок перегона стада" if l == "ru" else "Safe Grazing Horizon",
                "speech": (
                    "Bu bo‘limda poda yuklamasi, pichan tejami va qachon keyingi uchastkaga ko‘chish kerakligi chiqadi."
                    if l == "uz"
                    else "Здесь система сравнивает сценарии нагрузки, экономию на сене и день перегона стада."
                    if l == "ru"
                    else "Watch the paddock schedule update dynamically so herders know when to rotate and how much hay they save."
                ),
            },
        ],
        "/compare": [
            {
                "title": "Hududlarni taqqoslash" if l == "uz" else "Сравнение пастбищ" if l == "ru" else "Side-by-Side Comparison",
                "speech": (
                    f"Taqqoslash sahifasida {zone_name} va {alt_zone} yem zaxirasi hamda suv masofasini yonma-yon solishtiramiz."
                    if l == "uz"
                    else f"На экране сравнения сопоставляем {zone_name} и {alt_zone} по корму, риску и воде."
                    if l == "ru"
                    else f"On Compare, herders contrast {zone_name} against {alt_zone} across biomass, risk, and potable water."
                ),
            },
        ],
        "/map": [
            {
                "title": "3D Relyef va Paddok xaritasi" if l == "uz" else "3D Карта и водопои" if l == "ru" else "3D Satellite Atlas",
                "speech": (
                    "3D xaritada tog‘ relyefi, suv quduqlarigacha aniq masofa va yong‘in nuqtalarini jonli aylantirib ko‘ramiz."
                    if l == "uz"
                    else "На 3D-карте видны рельеф, реальные родники и спутниковые очаги пожаров NASA FIRMS."
                    if l == "ru"
                    else "Here on the 3D Atlas we inspect elevation, mapped drinking springs, and live satellite fire alerts."
                ),
            },
        ],
        "/field": [
            {
                "title": "360° Maydon ko‘rigi" if l == "uz" else "Обзор поля 360°" if l == "ru" else "360° Field Walkthrough",
                "speech": (
                    "360° maydon moduli cho‘p va tuproq namligini xuddi yaylovning o‘zida yurgandek ko‘rsatib beradi."
                    if l == "uz"
                    else "Режим 360° позволяет осмотреть пастбище изнутри с данными о флоре, влаге и воде."
                    if l == "ru"
                    else "Field 360 lets herders pan around real biome panoramas overlaid with forage and water markers."
                ),
            },
        ],
        "/vision": [
            {
                "title": "Vision AI o‘t diagnostikasi" if l == "uz" else "Vision ИИ сканер" if l == "ru" else "Vision AI Scanner",
                "speech": (
                    "Vision AI smartfon surati orqali yashil o‘t, quruq qoldiq va sho‘rlanish foizini soniyada aniqlaydi."
                    if l == "uz"
                    else "Vision ИИ по фото травы мгновенно считает долю зелёного покрова и рекомендуемую нагрузку."
                    if l == "ru"
                    else "Vision AI scans any pasture photo to measure green canopy vs bare soil and safe grazing density."
                ),
            },
        ],
        "/hub": [
            {
                "title": "Iqlim radar va Oflayn SMS" if l == "uz" else "Радар и офлайн *777#" if l == "ru" else "Climate Hub & *777# USSD",
                "speech": (
                    "Bu markazda yong‘in xavfi radari, sug‘urta indekslari va internetsiz cho‘ponlar uchun *777# xizmati ishlaydi."
                    if l == "uz"
                    else "В хабе работают радар пожаров, расчёт углерода и офлайн USSD-команды *777# без интернета."
                    if l == "ru"
                    else "Climate & Herd Hub brings wildfire radar, drought indices, and offline *777# guidance together."
                ),
            },
        ],
        "/lab": [
            {
                "title": "3D Tuproq va Sun’iy yo‘ldosh" if l == "uz" else "3D Лаборатория почвы" if l == "ru" else "3D Soil & Landsat Lab",
                "speech": (
                    "3D laboratoriyada tuproq ildiz qatlamlari namligi va sun’iy yo‘ldosh spektrini interaktiv ko‘rasiz."
                    if l == "uz"
                    else "В 3D-лаборатории показаны слои влажности почвы и спектральные каналы спутника."
                    if l == "ru"
                    else "Inside 3D Lab you can dissect root-zone soil moisture horizons and satellite spectral layers."
                ),
            },
        ],
        "/sources": [
            {
                "title": "Manbalar va CSV Yuklash" if l == "uz" else "Источники и CSV" if l == "ru" else "Data & Upload",
                "speech": (
                    "Manbalar bo‘limida ilmiy asoslar ko‘riladi va o‘zingizning CSV yoki GeoJSON ma’lumotingizni yuklaysiz."
                    if l == "uz"
                    else "В разделе источников открывается методика и загрузка ваших CSV или GeoJSON данных."
                    if l == "ru"
                    else "On Data & Sources you inspect open telemetry provenance and upload custom CSV or GeoJSON files."
                ),
            },
        ],
        "/settings": [
            {
                "title": "Sozlamalar va Ovozlar" if l == "uz" else "Настройки и голоса" if l == "ru" else "Settings & Voices",
                "speech": (
                    "Sozlamalarda til, valyuta, 3D rejim, oflayn kesh va Madina, Emma yoki Kore ovozlari boshqariladi."
                    if l == "uz"
                    else "В настройках меняются язык, валюта, 3D-графика, офлайн-кэш и голоса Madina, Emma или Kore."
                    if l == "ru"
                    else "In Settings you configure language, currency, 3D power mode, offline cache, and NURA voices."
                ),
            },
        ],
    }

    emotions_cycle = ["happy", "pointing", "talking", "thinking", "happy"]
    warm_greetings = {
        "uz": "Salom, men NURA!",
        "ru": "Привет, я NURA!",
        "en": "Hi, I am NURA!",
    }
    stops: list[dict[str, Any]] = []
    for idx, route in enumerate(chosen_routes):
        meta = SITE_MODULES[route]
        entry = rng.choice(bank[route])
        speech_txt = entry["speech"]
        if idx == 0 and "nura" not in speech_txt.lower():
            speech_txt = f"{warm_greetings[l]} {speech_txt}"
        if route == "/settings":
            speech_txt = _scrub_settings_vendor_terms(speech_txt)
        speech_txt = _short_speech(speech_txt, 24)
        if route in ("/conditions", "/compare"):
            pid = digest["drop_id"]
        elif route in ("/planner", "/lab"):
            pid = focus_zone
        else:
            pid = digest["lush_id"]
        action_type = meta["action_types"][0]
        stops.append({
            "id": f"stop_{idx}_{route.strip('/') or 'home'}",
            "route": route,
            "nav_testid": meta["nav_testid"],
            "target_selector": meta["target_selector"],
            "secondary_selector": meta["secondary_selector"],
            "action_type": action_type,
            "emotion": emotions_cycle[idx % len(emotions_cycle)],
            "pasture_id": pid,
            "month_index": month_pick,
            "head_count": herd_pick,
            "title": entry["title"],
            "speech": speech_txt,
        })

    end_line, bye_line = DEFAULT_ENDINGS[l]
    return {
        "ok": True,
        "source": "dynamic_fallback",
        "lang": l,
        "seed": seed,
        "stops": stops,
        "ending_line": end_line,
        "farewell_line": bye_line,
    }


async def plan_dynamic_tour(
    lang: str = "en",
    seed: int | None = None,
    recent_routes: list[str] | None = None,
    current_route: str = "/",
    llm_override: Any = None,
) -> dict[str, Any]:
    """Generate a unique, AI-directed concise full-site tour covering all core AgroPulse sections."""
    l = (lang or "en").strip().lower()[:2]
    if l not in ("uz", "ru", "en"):
        l = "en"
    eff_seed = seed if seed is not None else random.randint(1000, 999999)
    digest = _telemetry_digest()
    llm = llm_override or build_llm()

    # Fast deterministic multi-variant full-site fallback when MockLLM or unconfigured
    if getattr(llm, "name", "") == "mock" or not getattr(llm, "configured", False):
        return build_dynamic_fallback_plan(l, eff_seed, recent_routes)

    lang_name = "Uzbek (Latin script)" if l == "uz" else "Russian" if l == "ru" else "English"
    full_routes = ["/", "/conditions", "/planner", "/compare", "/map", "/field", "/vision", "/hub", "/lab", "/sources", "/settings"]
    modules_brief = "\n".join(
        f'- "{r}": {SITE_MODULES[r]["name"]["en"]} | actions={SITE_MODULES[r]["action_types"]}'
        for r in full_routes
        if r in SITE_MODULES
    )
    pasture_ids = ", ".join(p["id"] for p in store.active.pastures[:12])
    avoid = ", ".join(recent_routes or []) or "none"

    prompt = (
        f"You are NURA, an animated 3D flying robot tour guide on AgroPulse Uzbekistan.\n"
        f"Compose a COMPLETE yet CRISP guided tour covering ALL 11 user-facing platform pages in {lang_name}.\n"
        f"Variation seed: {eff_seed}. Recent route order: [{avoid}]. Current page: {current_route}.\n"
        f"GROUND-TRUTH FACTS (NEVER INVERT THESE!):\n"
        f"- Total zones: {digest['count']}\n"
        f"- Healthiest NDVI in May: Boysun Mountain Meadow (boysun_mountains, NDVI 0.74) & Zaamin Sub-Alpine Yaylov (zaamin_alpine, NDVI 0.72)\n"
        f"- Driest / lowest NDVI in May: Aralkum Saxaul (aralkum_saxaul, 0.25), Central Kyzylkum (central_kyzylkum, 0.29), Ustyurt & Muynak (ustyurt_muynak, 0.31)\n"
        f"- Steepest Jun->Jul drop: {digest['drop_id']} ({digest['drop_name']}, -0.14)\n"
        f"- Elevations: max chimgan_bostanliq (2,180m), min aralkum_saxaul (62m)\n"
        f"- Dry-only water zones: aidar_arnasay, guzor_steppe, aralkum_saxaul\n"
        f"Sample valid pasture IDs: {pasture_ids}.\n\n"
        f"ALL 11 CORE PLATFORM ROUTES (include ALL 11 distinctly, start on '/' and finish on '/settings' or '/sources'):\n{modules_brief}\n\n"
        f"STRICT RULES:\n"
        f"1. Stop 0 on '/' MUST warmly greet the visitor as NURA and briefly introduce AgroPulse.\n"
        f"2. Include 10 to 11 DISTINCT routes covering the WHOLE website briefly (from Overview to Conditions, Planner, Compare, 3D Map, Field 360, Vision AI, Climate Hub, 3D Soil Lab, Sources, and Settings).\n"
        f"3. Keep EVERY 'speech' ultra-crisp and factual: 12 to 22 words MAX! No fluff.\n"
        f"4. For '/settings', describe language/currency/3D/AI/offline/voices (Madina, Emma, Kore) WITHOUT technical vendor names.\n"
        f"5. Return STRICT JSON ONLY:\n"
        f'{{"stops":[{{"route":"...","title":"...","speech":"...","pasture_id":"...","month_index":4,"head_count":350,"action_type":"...","emotion":"happy|pointing|talking|thinking"}}],'
        f'"ending_line":"invite user to ask questions below so NURA can open any page and prove it","farewell_line":"short warm goodbye"}}'
    )

    fallback_plan = build_dynamic_fallback_plan(l, eff_seed, recent_routes)
    fallback_by_route = {st["route"]: st for st in fallback_plan["stops"]}

    try:
        res = await asyncio.wait_for(
            llm.complete([{"role": "user", "content": prompt}], tools=[]),
            timeout=13.0,
        )
        parsed = _extract_json_block(res.content)
        if not parsed or not isinstance(parsed.get("stops"), list):
            return fallback_plan

        sanitized: list[dict[str, Any]] = []
        seen_routes: set[str] = set()
        for raw_stop in parsed["stops"]:
            if not isinstance(raw_stop, dict):
                continue
            r = str(raw_stop.get("route") or "").strip()
            if r in seen_routes:
                continue
            clean_stop = _sanitize_stop(raw_stop, len(sanitized), l, digest)
            if clean_stop:
                if clean_stop["route"] == "/settings":
                    clean_stop["speech"] = _scrub_settings_vendor_terms(clean_stop["speech"])
                if not _is_factually_sane(clean_stop["speech"], digest) and r in fallback_by_route:
                    clean_stop["speech"] = fallback_by_route[r]["speech"]
                seen_routes.add(r)
                sanitized.append(clean_stop)
            if len(sanitized) >= 11:
                break

        if len(sanitized) < 4:
            return fallback_plan

        # Guarantee complete site walkthrough by filling any missing core route in natural order
        for r in full_routes:
            if r not in seen_routes and r in fallback_by_route:
                fb = dict(fallback_by_route[r])
                fb["id"] = f"stop_{len(sanitized)}_{r.strip('/') or 'home'}"
                sanitized.append(fb)
                seen_routes.add(r)

        def_end, def_bye = DEFAULT_ENDINGS[l]
        ending = _short_speech(str(parsed.get("ending_line") or def_end), 22) or def_end
        farewell = _short_speech(str(parsed.get("farewell_line") or def_bye), 18) or def_bye
        return {
            "ok": True,
            "source": "gemini",
            "model": getattr(llm, "model", ""),
            "lang": l,
            "seed": eff_seed,
            "stops": sanitized,
            "ending_line": ending,
            "farewell_line": farewell,
        }
    except Exception:
        return fallback_plan


_PASTURE_ALIASES: list[tuple[str, str]] = [
    ("zomin", "zaamin_alpine"),
    ("zaamin", "zaamin_alpine"),
    ("зомин", "zaamin_alpine"),
    ("заамин", "zaamin_alpine"),
    ("nurot", "nuratau_piedmont"),
    ("nurat", "nuratau_piedmont"),
    ("nuorata", "nuratau_piedmont"),
    ("нурат", "nuratau_piedmont"),
    ("нурот", "nuratau_piedmont"),
    ("qizilqum", "central_kyzylkum"),
    ("kyzyl", "central_kyzylkum"),
    ("кызылкум", "central_kyzylkum"),
    ("ustyurt", "ustyurt_muynak"),
    ("mo'ynoq", "ustyurt_muynak"),
    ("mo‘ynoq", "ustyurt_muynak"),
    ("moynoq", "ustyurt_muynak"),
    ("muyn", "ustyurt_muynak"),
    ("муйнак", "ustyurt_muynak"),
    ("устюрт", "ustyurt_muynak"),
    ("boysun", "boysun_mountains"),
    ("baysun", "boysun_mountains"),
    ("байсун", "boysun_mountains"),
    ("aydar", "aidar_arnasay"),
    ("aidar", "aidar_arnasay"),
    ("arnasay", "aidar_arnasay"),
    ("айдар", "aidar_arnasay"),
    ("chimgan", "chimgan_bostanliq"),
    ("chotqol", "chimgan_bostanliq"),
    ("bostanliq", "chimgan_bostanliq"),
    ("bostonliq", "chimgan_bostanliq"),
    ("чимган", "chimgan_bostanliq"),
    ("buxoro", "bukhara_karakul"),
    ("bukhara", "bukhara_karakul"),
    ("qorako", "bukhara_karakul"),
    ("бухар", "bukhara_karakul"),
    ("xorazm", "khorezm_oasis"),
    ("khorezm", "khorezm_oasis"),
    ("tugai", "khorezm_oasis"),
    ("хорезм", "khorezm_oasis"),
    ("sox", "sokh_piedmont"),
    ("so‘x", "sokh_piedmont"),
    ("sokh", "sokh_piedmont"),
    ("fargona", "sokh_piedmont"),
    ("farg‘on", "sokh_piedmont"),
    ("fergana", "sokh_piedmont"),
    ("ферган", "sokh_piedmont"),
    ("kitob", "kitab_ridge"),
    ("kitab", "kitab_ridge"),
    ("shahrisabz", "kitab_ridge"),
    ("китаб", "kitab_ridge"),
    ("baxmal", "bakhmal_uplands"),
    ("bakhmal", "bakhmal_uplands"),
    ("бахмал", "bakhmal_uplands"),
    ("sherobod", "sherabad_steppe"),
    ("sherabad", "sherabad_steppe"),
    ("шерабад", "sherabad_steppe"),
    ("qonimeh", "konimex_desert"),
    ("konimex", "konimex_desert"),
    ("konimekh", "konimex_desert"),
    ("канимех", "konimex_desert"),
    ("aralkum", "aralkum_saxaul"),
    ("orolqum", "aralkum_saxaul"),
    ("orol", "aralkum_saxaul"),
    ("saxaul", "aralkum_saxaul"),
    ("аралкум", "aralkum_saxaul"),
    ("mirzach", "mirzachul_steppe"),
    ("sardoba", "mirzachul_steppe"),
    ("мирзачул", "mirzachul_steppe"),
    ("guzor", "guzor_steppe"),
    ("g‘uzor", "guzor_steppe"),
    ("g'uzor", "guzor_steppe"),
    ("гузар", "guzor_steppe"),
    ("dehqonobod", "dehqonobod_uplands"),
    ("dexqonobod", "dehqonobod_uplands"),
    ("dehkanabad", "dehqonobod_uplands"),
    ("xonobod", "khanabad_meadow"),
    ("khanabad", "khanabad_meadow"),
    ("qoradaryo", "khanabad_meadow"),
    ("andijon", "khanabad_meadow"),
    ("andijan", "khanabad_meadow"),
    ("chust", "kamchik_highland"),
    ("qamchiq", "kamchik_highland"),
    ("kamchik", "kamchik_highland"),
    ("namangan", "chadak_highland"),
    ("chodak", "chadak_highland"),
    ("chadak", "chadak_highland"),
    ("ohangaron", "ohangaron_foothills"),
    ("ahangaran", "ohangaron_foothills"),
    ("ахангаран", "ohangaron_foothills"),
    ("zarafshon", "zarafshan_foothills"),
    ("zarafshan", "zarafshan_foothills"),
    ("samarqand", "zarafshan_foothills"),
    ("samarkand", "zarafshan_foothills"),
    ("qo‘shrabot", "kushrabat_steppe"),
    ("qoshrabot", "kushrabat_steppe"),
    ("kushrabat", "kushrabat_steppe"),
]


def _parse_month_from_question(question: str, default_month: int) -> int:
    low = (question or "").lower()
    month_tokens: list[tuple[tuple[str, ...], int]] = [
        (("yanvar", "january", "январ", " yan "), 0),
        (("fevral", "february", "феврал", " fev "), 1),
        (("mart", "march", "март"), 2),
        (("aprel", "april", "апрел"), 3),
        (("may ", " may", "май"), 4),
        (("iyun", "june", "июн"), 5),
        (("iyul", "july", "июл"), 6),
        (("avgust", "august", "август"), 7),
        (("sentabr", "sentyabr", "september", "сентябр"), 8),
        (("oktabr", "october", "октябр"), 9),
        (("noyabr", "november", "ноябр"), 10),
        (("dekabr", "december", "декабр"), 11),
    ]
    padded = f" {low} "
    for keys, idx in month_tokens:
        if any(k in padded for k in keys):
            return idx
    return store.active.clamp_month(default_month)


def _detect_pastures_from_question(question: str, fallback_pid: str) -> list[str]:
    low = " " + (question or "").lower()
    hits: list[str] = []
    for kw, pid in _PASTURE_ALIASES:
        if kw in low and pid in store.active.by_id and pid not in hits:
            hits.append(pid)
    for p in store.active.pastures:
        if p["id"] in hits:
            continue
        pname = p["name"].lower()
        prov = p["province"].lower()
        first_tok = pname.split()[0]
        if (first_tok and len(first_tok) > 3 and first_tok in low) or p["id"] in low or (prov.split()[0] in low and len(prov.split()[0]) > 4):
            hits.append(p["id"])
    if not hits:
        fallback = fallback_pid if fallback_pid in store.active.by_id else store.active.pastures[0]["id"]
        hits.append(fallback)
    return hits


def _parse_head_and_livestock(question: str, default_heads: int, default_lt: str) -> tuple[int, str]:
    low = (question or "").lower()
    lt = default_lt if default_lt in ("sheep_goat", "cattle", "horse") else "sheep_goat"
    if any(k in low for k in ("qoramol", "sigir", "cattle", "cow", "коров", "крс")):
        lt = "cattle"
    elif re.search(r"\b(ot|otlar|yilqi|horse|horses|лошад\w*|кони)\b", low):
        lt = "horse"
    elif any(k in low for k in ("qo‘y", "qo'y", "qoy", "echki", "sheep", "goat", "овц", "баран", "коз")):
        lt = "sheep_goat"
    m = re.search(
        r"(\d[\d\s,]{0,6})\s*(?:bosh|ta|head|гол\w*|sheep|goat|qoy|qo‘y|qo'y|echki|qoramol|sigir|cattle|cow|ot\b|otlar|yilqi|horse|крс|овц\w*|баран\w*|коз\w*|коров\w*|лошад\w*)",
        low,
    )
    heads = default_heads
    if m:
        try:
            heads = max(50, min(25000, int(re.sub(r"[\s,]", "", m.group(1)))))
        except ValueError:
            heads = default_heads
    return heads, lt


def _water_desc(zone: dict[str, Any], lang: str) -> str:
    nw = zone.get("nearest_water")
    if isinstance(nw, dict) and nw.get("name"):
        st = str(nw.get("seasonality") or nw.get("status") or "perennial")
        if lang == "uz":
            st_lbl = "yil davomida" if st in ("perennial", "year_round") else "mavsumiy" if "season" in st else st
            return f"{nw['name']} ({nw['distance_km']} km, {st_lbl})"
        if lang == "ru":
            st_lbl = "круглый год" if st in ("perennial", "year_round") else "сезонный" if "season" in st else st
            return f"{nw['name']} ({nw['distance_km']} км, {st_lbl})"
        return f"{nw['name']} ({nw['distance_km']} km, {st})"
    dry = zone.get("nearest_dry_water")
    if isinstance(dry, dict) and dry.get("name"):
        if lang == "uz":
            return f"faqat qurigan manba: {dry['name']} ({dry['distance_km']} km)"
        if lang == "ru":
            return f"только пересохший источник: {dry['name']} ({dry['distance_km']} км)"
        return f"only dry source: {dry['name']} ({dry['distance_km']} km)"
    return "no potable source" if lang == "en" else ("ichimlik suvi topilmadi" if lang == "uz" else "питьевая вода не найдена")


def _sanitize_qa_step(
    raw: dict[str, Any],
    idx: int,
    lang: str,
    default_pid: str,
    default_month: int,
    default_heads: int,
    default_lt: str,
) -> dict[str, Any] | None:
    proof_key = str(raw.get("proof_target") or "").strip()
    pt = PROOF_TARGETS.get(proof_key)
    route = str(raw.get("route") or (pt["route"] if pt else "/map")).strip()
    if route not in SITE_MODULES:
        return None
    mod = SITE_MODULES[route]
    target_sel = pt["target"] if (pt and pt["route"] == route) else mod["target_selector"]
    sec_sel = pt["secondary"] if (pt and pt["route"] == route) else mod["secondary_selector"]

    pid = str(raw.get("pasture_id") or default_pid).strip()
    if pid not in store.active.by_id:
        pid = default_pid
    cmp_pid = str(raw.get("compare_target_id") or "").strip()
    if cmp_pid and cmp_pid not in store.active.by_id:
        cmp_pid = ""
    try:
        month_idx = max(0, min(11, int(raw.get("month_index", default_month))))
    except (TypeError, ValueError):
        month_idx = default_month
    try:
        heads = max(50, min(25000, int(raw.get("head_count", default_heads))))
    except (TypeError, ValueError):
        heads = default_heads
    lt = str(raw.get("livestock_type") or default_lt).strip()
    if lt not in ("sheep_goat", "cattle", "horse"):
        lt = default_lt
    emotion = str(raw.get("emotion") or "pointing").strip()
    if emotion not in VALID_EMOTIONS:
        emotion = "pointing"
    action_type = str(raw.get("action_type") or mod["action_types"][0]).strip()
    map_mode = str(raw.get("map_mode") or ("focus_zone" if route == "/map" else "")).strip()
    if map_mode not in ("", "focus_zone", "orbit3d", "firms", "migration"):
        map_mode = "focus_zone" if route == "/map" else ""
    if proof_key == "map_firms" and route == "/map":
        map_mode = "firms"
    elif proof_key == "map_migration" and route == "/map":
        map_mode = "migration"
    hub_tab = str(raw.get("hub_tab") or "").strip()
    lab_scene = str(raw.get("lab_scene") or "").strip()
    title = str(raw.get("title") or mod["name"].get(lang, mod["name"]["en"])).strip()[:64]
    speech_raw = str(raw.get("speech") or "")
    if route == "/settings":
        speech_raw = _scrub_settings_vendor_terms(speech_raw)
    speech = _short_speech(speech_raw, 40)
    if len(speech) < 8:
        return None
    zone_obj = store.active.by_id.get(pid, {})
    center = zone_obj.get("center") or [66.5, 40.5]
    return {
        "id": f"qa_{idx}_{route.strip('/') or 'home'}",
        "route": route,
        "nav_testid": mod["nav_testid"],
        "target_selector": target_sel,
        "secondary_selector": sec_sel,
        "action_type": action_type,
        "emotion": emotion,
        "pasture_id": pid,
        "compare_target_id": cmp_pid,
        "center": center,
        "month_index": month_idx,
        "head_count": heads,
        "livestock_type": lt,
        "map_mode": map_mode,
        "hub_tab": hub_tab,
        "lab_scene": lab_scene,
        "title": title,
        "speech": speech,
    }


def _zone_snapshot(pid: str, month_index: int) -> dict[str, Any]:
    """Build a snapshot dict guaranteed to carry both id and pasture_id keys."""
    snap = store.active.pasture_snapshot(pid, month_index)
    snap.setdefault("id", snap["pasture_id"])
    return snap


SITE_FEATURE_CATALOG = """WEBSITE MODULES & EXACT SECTIONS:
- / (Overview): National KPI ledger, 3D Earth-Satellite viewer, featured zones, quick Start Demo button.
- /conditions (Conditions): Sortable priority table showing Jun->Jul NDVI shifts across all 24 zones + right-side Field Notebook (visit date, grass cm, water check, CSV export).
- /planner (Rotation Planner): Herd headcount slider (50..25000) & livestock selector (sheep_goat 1 AE, cattle 5 AE, horse 4.5 AE), 45% proper-use grazing days (0 full days + hours when feed < 1 day), 4-paddock rotation schedule, alfalfa hay savings ($ & UZS).
- /compare (Compare): Side-by-side cards comparing any 2 of 24 zones (NDVI, forage kg DM, area ha, elevation m, risk, water) + full sortable 24-zone national ranking table.
- /map (3D Map): MapLibre 3D DEM terrain, paddock green polygons, water source pins & 3km buffer, herd corridor, NASA FIRMS fire layer drawer ('Layers'), clickable elevation/NDVI/water metric chips.
- /field (Field 360): Real equirectangular 360° biome panorama + Neo-3D mode toggle + GeoGuessr quiz mode + tactical radar & audio briefing.
- /vision (Vision AI): Upload quadrat grass photo -> green vegetation %, dry residue %, bare soil %, safe load & salinity check.
- /hub (Climate & Herd Hub, 11 tabs): vf (Virtual Fence & THI/GDD heat stress), fire (NASA FIRMS hotspot broadcast), timemachine (multi-month Sentinel replay), offline (*777# USSD SMS simulator), roi (herd ROI), carbon (saxaul carbon revenue), insurance (IBLI drought insurance payouts), nutrition (ewe/lamb/cattle ration & methane), dust (degraded hectare restoration), alerts (2-way Telegram @chopon_alertbot broadcasts), data (CSV/GeoJSON upload).
- /lab (3D Soil Lab): Interactive Three.js root-zone soil moisture horizons & spectral bands.
- /sources (Sources & Upload): Data provenance catalog (Copernicus Sentinel-2, NASA FIRMS, Open-Meteo, AWS DEM) + inline CSV/GeoJSON uploader & dataset reset.
- /about (About & Methodology): 45% Proper-Use Carrying Capacity equation, AE animal units, AI/satellite readiness overview.
- /settings (Settings - NEVER expose vendor/model names!): 6 user-facing cards & controls:
  1) settings_actions (top header): Export JSON profile backup & Reset Defaults button;
  2) settings_lang: Language (EN / O'Z / RU), Currency (USD / UZS), UZS Exchange Rate input, Alfalfa Hay USD/ton benchmark;
  3) settings_graphics: 3D DEM Relief toggle, Reduce Motion animation toggle, Field 360 Auto-Pan toggle, NURA Low-Power 3D toggle;
  4) settings_ai: Auto-Speak AI answers, Interactive SFX sounds toggle, Tour Background Music (BGM) toggle, AI Depth (Concise vs Detailed), Clear History button;
  5) settings_offline: Guest / Sign-in Account box + "Save 24 zones for offline mode" pre-cache button;
  6) settings_voice: NURA Voice selector with Madina/Ava/Svetlana (Standard), Emma (Cheerful), Kore (Primary), plus Test Voice button & equalizer."""


def _build_settings_walkthrough(lang: str, pid: str, month: int, heads: int, lt: str) -> list[dict[str, Any]]:
    l = lang if lang in ("uz", "ru", "en") else "en"
    if l == "uz":
        items = [
            ("settings_lang", "1. Til va Valyuta", "Bu kartada interfeys tilini, USD yoki so‘m valyutasini, valyuta kursini va pichan narxini sozlaysiz. Tepada esa JSON nusxa yuklash va tiklash tugmalari bor."),
            ("settings_graphics", "2. 3D Grafika va Qulaylik", "Bu yerda 3D relyefni, harakatlarni kamaytirishni, 360 darajali avto-aylanishni hamda kuchsiz qurilmalar uchun NURA Yengil 3D rejimini yoqib-o‘chirasiz."),
            ("settings_ai", "3. AI Studiyasi va Tovushlar", "Bu blokda javoblarni ovozda o‘qish, tugma va parvoz SFX effektlari, fon musiqasi, javob chuqurligi va suhbat tarixini tozalash boshqariladi."),
            ("settings_offline", "4. Oflayn Kesh va Hisob", "Bu kartada akkaunt holati ko‘rinadi va dashtga chiqishdan oldin barcha 24 yaylov zonasini internetsiz oflayn rejim uchun saqlab qo‘yasiz."),
            ("settings_voice", "5. NURA Ovozlari", "Pastdagi ovoz panelida Madina, quvnoq Emma yoki Kore ovozini tanlab, Ovozni sinab ko‘rish tugmasi bilan jonli tinglab ko‘rasiz."),
        ]
    elif l == "ru":
        items = [
            ("settings_lang", "1. Язык и валюта", "Здесь настраиваются язык интерфейса, валюта USD или сум, курс и цена сена, а сверху доступны экспорт JSON и сброс."),
            ("settings_graphics", "2. 3D-графика и доступность", "В этом блоке включаются 3D-рельеф, снижение анимаций, авто-поворот панорам 360° и облегчённый 3D-режим NURA."),
            ("settings_ai", "3. Настройки ИИ и звука", "Здесь управляются автоозвучка ответов, эффекты SFX, фоновая музыка тура, глубина анализа и очистка истории."),
            ("settings_offline", "4. Офлайн-кэш и аккаунт", "В карточке профиля можно войти в аккаунт и заранее сохранить все 24 пастбища для работы в степи без интернета."),
            ("settings_voice", "5. Голос NURA", "В нижней панели выбираются голоса Светлана, энергичная Emma или Kore с кнопкой быстрой проверки звучания."),
        ]
    else:
        items = [
            ("settings_lang", "1. Language & Currency", "Here you switch language, USD or UZS currency, exchange rate, and hay price, while the top bar exports JSON backups or resets defaults."),
            ("settings_graphics", "2. 3D Graphics & Power", "This card controls 3D terrain DEM, reduced motion, Field 360 auto-pan, and NURA Low-Power 3D mode for lighter laptops."),
            ("settings_ai", "3. AI Studio & Audio FX", "Here you toggle auto-speak answers, flight sound effects, tour music, response depth, and clear saved chat history."),
            ("settings_offline", "4. Offline Cache & Account", "This section manages your account login and caches all 24 pasture zones locally for offline steppe fieldwork."),
            ("settings_voice", "5. NURA Voice Switcher", "At the bottom you choose Ava, cheerful Emma, or Kore and preview the active voice right away."),
        ]
    return [
        {
            "route": "/settings",
            "proof_target": pt,
            "pasture_id": pid,
            "month_index": month,
            "head_count": heads,
            "livestock_type": lt,
            "action_type": "scroll_inspect",
            "emotion": "pointing",
            "title": title,
            "speech": speech,
        }
        for pt, title, speech in items
    ]


def _is_grazing_calc_question(q_low: str) -> bool:
    """True when the question asks about herd grazing duration, feed days, or paddock rotation."""
    grazing_hits = any(
        k in q_low
        for k in (
            "poda",
            "herd",
            "стад",
            "qancha kun",
            "necha kun",
            "how many days",
            "сколько дней",
            "qoramol",
            "cattle",
            "qo‘y",
            "qo'y",
            "qoy",
            "sheep",
            "otlat",
            "rotat",
            "aylanma",
            "ko‘ch",
            "ko'ch",
            "reja",
            "planner",
            "bosh",
        )
    )
    if not grazing_hits:
        return False
    explicit_count = _parse_head_and_livestock(q_low, -1, "sheep_goat")[0] != -1
    if explicit_count:
        return True
    non_grazing_topics = ("*777", "ussd", "formula", "45%", "qayerdan olin", "источник", "source", "setting", "sozlam")
    return not any(t in q_low for t in non_grazing_topics)


def build_visual_answer_fallback(
    question: str,
    lang: str = "en",
    selected_pasture: str = "nuratau_piedmont",
    month_index: int = 4,
    livestock_type: str = "sheep_goat",
    head_count: int = 350,
) -> dict[str, Any]:
    """Deterministic dataset- and UI-grounded visual proof builder for both easy and complex queries."""
    l = lang if lang in ("uz", "ru", "en") else "en"
    q_low = (question or "").lower()
    pids = _detect_pastures_from_question(question, selected_pasture)
    pid = pids[0]
    heads, lt = _parse_head_and_livestock(question, head_count, livestock_type)
    eff_month = _parse_month_from_question(question, month_index)
    digest = _telemetry_digest()

    want_settings = any(k in q_low for k in ("setting", "sozlam", "настрой", "ovoz", "voice", "голос", "valyut", "currency", "oflayn kesh", "offline cache", "sfx", "bgm", "eksport"))
    want_about = any(k in q_low for k in ("formula", "metod", "method", "45%", "proper", "me'yor", "me’yor", "hayvon birligi", "animal unit", "tizim haqida", "about"))
    want_sources = any(k in q_low for k in ("manba", "source", "yukla", "upload", "csv", "geojson", "источник", "загруз", "qayerdan olin"))
    want_site = any(k in q_low for k in ("barcha sahifa", "hamma sahifa", "saytni tushuntir", "to‘liq ko‘rsat", "to'liq ko'rsat", "whole site", "all pages", "весь сайт"))
    want_drop = any(k in q_low for k in ("iyul", "july", "июл", "drop", "pasay", "спад", "паден", "kondits", "holat", "condition"))
    want_dry_water = any(k in q_low for k in ("quri", "yo'q", "yo‘q", "ichimlik", "suv topil", "dry water", "only dry", "пересох", "без воды", "нет воды"))
    want_water = want_dry_water or any(k in q_low for k in ("suv", "water", "вод", "quduq", "buloq", "well", "spring", "rodnik"))
    want_elev = any(k in q_low for k in ("baland", "elev", "height", "высо", "metr", "relyef", "relief", "tog", "горы"))
    want_high = any(k in q_low for k in ("eng baland", "highest", "самая высок", "максимальн"))
    want_low = any(k in q_low for k in ("eng past", "lowest", "самая низк", "минимальн"))
    want_best = any(k in q_low for k in ("eng yaxshi", "eng sog", "best", "healthiest", "луш", "лучш", "здоров"))
    want_worst = any(k in q_low for k in ("yomon", "quruq", "worst", "driest", "arid", "худш", "сух"))
    want_fire = any(k in q_low for k in ("yong", "fire", "пожар", "firms"))
    want_migration = any(
        k in q_low
        for k in (
            "qayerga ko",
            "ko‘chish marshrut",
            "ko'chish marshrut",
            "marshrut",
            "migrat",
            "where to move",
            "relocat",
            "куда перег",
            "перегон",
        )
    )
    want_plan = (not want_migration) and _is_grazing_calc_question(q_low)
    want_cmp = len(pids) >= 2 or (want_high and want_low) or (want_best and want_worst) or any(k in q_low for k in ("taqqos", "compare", "сравн", "versus", " vs "))
    want_vision = any(k in q_low for k in ("vision", "rasm", "foto", "photo", "camera", "сурат"))
    want_360 = any(k in q_low for k in ("360", "panoram", "maydon", "field", "geoguessr"))
    want_lab = any(k in q_low for k in ("tuproq", "soil", "landsat", "root", "почв", "spectr"))
    want_hub = any(k in q_low for k in ("777", "ussd", "sms", "carbon", "uglerod", "sug‘urta", "sug'urta", "insurance", "hub", "iqlim", "fencing", "ratsion", "chang", "dust", "telegram"))

    if want_drop and ("iyul" in q_low or "july" in q_low or "июл" in q_low):
        eff_month = 6
    z = _zone_snapshot(pid, eff_month)
    raw_steps: list[dict[str, Any]] = []

    if want_settings:
        raw_steps.extend(_build_settings_walkthrough(l, pid, eff_month, heads, lt))
    elif want_site:
        overview_routes = ["/", "/conditions", "/planner", "/map", "/settings"]
        fb_tour = {st["route"]: st for st in build_dynamic_fallback_plan(l, 77)["stops"]}
        for rt in overview_routes:
            if rt in fb_tour:
                st = fb_tour[rt]
                raw_steps.append({
                    "route": rt,
                    "pasture_id": st["pasture_id"],
                    "month_index": st["month_index"],
                    "head_count": st["head_count"],
                    "action_type": st["action_type"],
                    "emotion": st["emotion"],
                    "title": st["title"],
                    "speech": st["speech"],
                })
    elif want_cmp:
        if want_high and want_low:
            pa, pb = digest["max_elev_id"], digest["min_elev_id"]
        elif want_best and want_worst:
            pa, pb = digest["lush_id"], digest["arid_id"]
        else:
            pa = pid
            pb = pids[1] if len(pids) >= 2 else (digest["arid_id"] if pid != digest["arid_id"] else digest["lush_id"])
        za, zb = _zone_snapshot(pa, eff_month), _zone_snapshot(pb, eff_month)
        raw_steps.append({
            "route": "/compare",
            "proof_target": "compare_cards",
            "pasture_id": pa,
            "compare_target_id": pb,
            "month_index": eff_month,
            "action_type": "click_compare",
            "emotion": "pointing",
            "title": f"{za['name'].split()[0]} vs {zb['name'].split()[0]}",
            "speech": (
                f"Taqqoslashda {za['name']} ({za['elevation_m']:,} m, NDVI {za['ndvi']:.2f}) va {zb['name']} ({zb['elevation_m']:,} m, NDVI {zb['ndvi']:.2f}) yonma-yon ko‘rsatildi."
                if l == "uz"
                else f"На экране сравнения показаны {za['name']} ({za['elevation_m']:,} м, NDVI {za['ndvi']:.2f}) и {zb['name']} ({zb['elevation_m']:,} м, NDVI {zb['ndvi']:.2f})."
                if l == "ru"
                else f"Comparing {za['name']} ({za['elevation_m']:,} m, NDVI {za['ndvi']:.2f}) side by side against {zb['name']} ({zb['elevation_m']:,} m, NDVI {zb['ndvi']:.2f})."
            ),
        })
    elif want_migration:
        mig = store.active.compute_migration_routes(pid, month_index=eff_month, livestock_type=lt, head_count=heads, limit=2)
        top = mig["routes"][0] if mig.get("routes") else None
        if top:
            raw_steps.append({
                "route": "/map",
                "proof_target": "map_migration",
                "pasture_id": pid,
                "compare_target_id": top["pasture_id"],
                "month_index": eff_month,
                "head_count": heads,
                "livestock_type": lt,
                "map_mode": "migration",
                "action_type": "toggle_map_layer",
                "emotion": "pointing",
                "title": f"Migration → {top['pasture_name'].split()[0]}",
                "speech": (
                    f"{z['name']} dan ko‘chish uchun eng qulay zaxira — {top['pasture_name']}: {top['distance_km']} km (~{top['travel_days']} kun), yem {top['dest_sustainable_days']} kun, suv — {top['water_name']}."
                    if l == "uz"
                    else f"Лучший маршрут перегона из {z['name']} — в {top['pasture_name']}: {top['distance_km']} км (~{top['travel_days']} дн), запас {top['dest_sustainable_days']} дн, вода: {top['water_name']}."
                    if l == "ru"
                    else f"Best migration target from {z['name']} is {top['pasture_name']}: {top['distance_km']} km (~{top['travel_days']} walk days), {top['dest_sustainable_days']} forage days, water at {top['water_name']}."
                ),
            })
    elif want_plan:
        sim = store.active.simulate_grazing(pid, livestock_type=lt, head_count=heads, month_index=eff_month)
        days = int(sim["total_sustainable_days"])
        exact_hrs = round(float(sim.get("total_usable_exact_hours", 0.0)), 1)
        exact_d = round(float(sim.get("total_usable_exact_days", 0.0)), 2)
        forage_kg = round(float(sim.get("usable_forage_kg", 0.0)))
        demand_kg = round(float(sim.get("daily_forage_demand_kg", 0.0)))
        excluded = sim.get("excluded_paddocks") or []
        excl_codes = ", ".join(str(x.get("code") or "") for x in excluded if x.get("code"))
        excl_hrs = ", ".join(f"{round(float(x.get('exact_hours', 0.0)), 1)}" for x in excluded[:2])
        if days == 0:
            extra_hr_txt = (
                f" ({exact_d} kun / {exact_hrs} soat: {forage_kg:,} kg yem / {demand_kg:,} kg talab)"
                if l == "uz"
                else f" ({exact_hrs} ч при {forage_kg:,} кг корма / {demand_kg:,} кг в день)"
                if l == "ru"
                else f" ({exact_hrs}h from {forage_kg:,} kg vs {demand_kg:,} kg/day)"
            )
        elif excluded and days <= 5:
            extra_hr_txt = (
                f" ({forage_kg:,} kg yem / {demand_kg:,} kg talab; {excl_codes} uchastkada 0 kun: {excl_hrs} soat)"
                if l == "uz"
                else f" ({forage_kg:,} кг / {demand_kg:,} кг в день; {excl_codes}: 0 полных дней, {excl_hrs} ч)"
                if l == "ru"
                else f" ({forage_kg:,} kg vs {demand_kg:,} kg/day; Paddock {excl_codes}: 0 full days, {excl_hrs}h)"
            )
        else:
            extra_hr_txt = (
                f" ({forage_kg:,} kg yem, {demand_kg:,} kg kunlik talab)"
                if l == "uz"
                else f" ({forage_kg:,} кг корма, {demand_kg:,} кг в день)"
                if l == "ru"
                else f" ({forage_kg:,} kg usable forage, {demand_kg:,} kg/day demand)"
            )
        raw_steps.append({
            "route": "/planner",
            "proof_target": "planner_slider",
            "pasture_id": pid,
            "month_index": eff_month,
            "head_count": heads,
            "livestock_type": lt,
            "action_type": "slide_herd",
            "emotion": "pointing",
            "title": f"{z['name'].split()[0]} · {heads:,}",
            "speech": (
                f"Rejada {z['name']} ({sim['month_label']}) uchun {heads:,} bosh: yem {days} to‘liq kunga yetadi{extra_hr_txt}."
                if l == "uz"
                else f"В планировщике для {z['name']} на {heads:,} голов: запас равен {days} полных дней{extra_hr_txt}."
                if l == "ru"
                else f"Planner simulation for {heads:,} head at {z['name']} ({sim['month_label']}): {days} full grazing days{extra_hr_txt}."
            ),
        })
    elif want_dry_water:
        dry_names = ", ".join(store.active.by_id[i]["name"].split()[0] for i in digest["dry_water_ids"][:3] if i in store.active.by_id)
        focus_dry = digest["dry_water_ids"][0] if digest["dry_water_ids"] else "aidar_arnasay"
        zd = _zone_snapshot(focus_dry, eff_month)
        raw_steps.append({
            "route": "/map",
            "proof_target": "map_water",
            "pasture_id": focus_dry,
            "month_index": eff_month,
            "map_mode": "focus_zone",
            "emotion": "pointing",
            "title": f"Dry Water · {zd['name'].split()[0]}",
            "speech": (
                f"Hozir 3 ta zonada — {dry_names} hududlarida ichimlik suvi yo‘q, faqat qurigan manba qayd etilgan."
                if l == "uz"
                else f"В трёх зонах — {dry_names} — нет питьевой воды, отмечены только пересохшие источники."
                if l == "ru"
                else f"Three zones — {dry_names} — currently report dry-only water sources with no potable drinking well."
            ),
        })
    elif want_about and want_sources:
        raw_steps.append({
            "route": "/sources",
            "proof_target": "sources_catalog",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "scroll_inspect",
            "emotion": "pointing",
            "title": "Sources & Provenance",
            "speech": (
                "Manbalar sahifasida Copernicus Sentinel-2, NASA FIRMS, Open-Meteo va AWS DEM sun’iy yo‘ldosh bazalari keltirilgan."
                if l == "uz"
                else "В разделе источников перечислены спутниковые базы Copernicus Sentinel-2, NASA FIRMS, Open-Meteo и AWS DEM."
                if l == "ru"
                else "On Sources we list our satellite provenance feeds: Copernicus Sentinel-2, NASA FIRMS, Open-Meteo, and AWS DEM."
            ),
        })
        raw_steps.append({
            "route": "/about",
            "proof_target": "about_formulas",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "scroll_inspect",
            "emotion": "pointing",
            "title": "45% Formula & AE",
            "speech": (
                "Tizim haqida sahifasida 45% foydali yem me’yori va qoramol, qo‘y-echki hamda ot uchun AE birlik formulalari berilgan."
                if l == "uz"
                else "На странице методики показана формула 45% допустимого стравливания и пересчёт условных единиц скота AE."
                if l == "ru"
                else "Here on About we show the 45% proper-use grazing formula and livestock AE conversion weights."
            ),
        })
    elif want_about:
        raw_steps.append({
            "route": "/about",
            "proof_target": "about_formulas",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "scroll_inspect",
            "emotion": "pointing",
            "title": "45% Formula & AE",
            "speech": (
                "Tizim haqida sahifasida 45% foydali yem me’yori va qoramol, qo‘y-echki hamda ot uchun AE birlik formulalari berilgan."
                if l == "uz"
                else "На странице методики показана формула 45% допустимого стравливания и пересчёт условных единиц скота AE."
                if l == "ru"
                else "Here on About we show the 45% proper-use grazing formula and livestock AE conversion weights."
            ),
        })
    elif want_sources:
        raw_steps.append({
            "route": "/sources",
            "proof_target": "sources_uploader",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "scroll_inspect",
            "emotion": "pointing",
            "title": "Sources & Upload",
            "speech": (
                "Manbalar sahifasida sun’iy yo‘ldosh bazalari ro‘yxati hamda o‘z CSV yoki GeoJSON faylingizni yuklab tahlil qilish moduli joylashgan."
                if l == "uz"
                else "В разделе источников видны спутниковые провайдеры и форма загрузки собственных CSV или GeoJSON файлов."
                if l == "ru"
                else "On Sources & Upload you verify satellite provenance and upload custom CSV or GeoJSON pasture files."
            ),
        })
    elif want_fire:
        raw_steps.append({
            "route": "/map",
            "proof_target": "map_firms",
            "pasture_id": pid,
            "month_index": eff_month,
            "map_mode": "firms",
            "emotion": "pointing",
            "title": "NASA FIRMS",
            "speech": (
                "Mana 3D xaritada Qatlamlar qutisidan NASA FIRMS termal yong‘in nuqtalarini yoqib ko‘rsatyapman."
                if l == "uz"
                else "Открываю 3D-карту и включаю спутниковые очаги пожаров NASA FIRMS в панели слоёв."
                if l == "ru"
                else "Opening the 3D Map and toggling NASA FIRMS live wildfire hotspots in the Layers drawer."
            ),
        })
    elif want_hub:
        tab = "offline" if ("777" in q_low or "sms" in q_low or "ussd" in q_low) else "insurance" if ("sug" in q_low or "insur" in q_low) else "carbon" if ("uglerod" in q_low or "carbon" in q_low) else "alerts" if "telegram" in q_low else "vf"
        raw_steps.append({
            "route": "/hub",
            "proof_target": f"hub_{tab}",
            "pasture_id": pid,
            "month_index": eff_month,
            "hub_tab": tab,
            "action_type": "switch_hub_tab",
            "emotion": "pointing",
            "title": f"Hub · {tab.upper()}",
            "speech": (
                "Iqlim va Poda markazida virtual to‘siq, NASA FIRMS ogohlantirishi, *777# oflayn SMS, uglerod krediti va qurg‘oqchilik sug‘urtasi jamlangan."
                if l == "uz"
                else "В Центре климата объединены виртуальная изгородь, радар пожаров, USSD *777#, углеродный расчёт и страхование."
                if l == "ru"
                else "Climate & Herd Hub unifies virtual fencing, fire alerts, offline *777# USSD, carbon credits, and drought insurance."
            ),
        })
    elif want_vision:
        raw_steps.append({
            "route": "/vision",
            "proof_target": "vision_stage",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "vision_scan",
            "emotion": "pointing",
            "title": "Vision AI",
            "speech": (
                "Mana Vision AI sahifasi: maydon rasmini yuklasangiz yashil qoplam va xavfsiz poda me’yorini darhol ko‘rsatadi."
                if l == "uz"
                else "Вот страница Vision ИИ: по фото травы система сразу оценивает покров и безопасную нагрузку."
                if l == "ru"
                else "Here is Vision AI: upload any grass quadrat photo to verify green canopy and safe herd capacity."
            ),
        })
    elif want_360:
        raw_steps.append({
            "route": "/field",
            "proof_target": "field_hud",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "step_360",
            "emotion": "happy",
            "title": f"360° · {z['name'].split()[0]}",
            "speech": (
                f"Mana {z['name']} 360 darajali dala ko‘rigi: biomassa, tuproq namligi va suv masofasini joyida ko‘ring."
                if l == "uz"
                else f"Открываю панораму 360° для {z['name']} с данными о биомассе, влаге почвы и водопое."
                if l == "ru"
                else f"Opening Field 360 for {z['name']} so you can inspect vegetation, soil moisture, and water live."
            ),
        })
    elif want_lab:
        raw_steps.append({
            "route": "/lab",
            "proof_target": "lab_canvas",
            "pasture_id": pid,
            "month_index": eff_month,
            "action_type": "lab_inspect",
            "emotion": "pointing",
            "title": "3D Soil Lab",
            "speech": (
                f"3D laboratoriyada {z['name']} tuproq qatlamlari va ildiz namligini ochib ko‘rsatayapman."
                if l == "uz"
                else f"В 3D-лаборатории показываю слои влажности почвы и корней для {z['name']}."
                if l == "ru"
                else f"Here in 3D Soil Lab we inspect root-zone soil moisture and spectral bands for {z['name']}."
            ),
        })
    elif want_drop and not want_elev and not want_water:
        z_jun = _zone_snapshot(pid, 5)
        z_jul = _zone_snapshot(pid, 6)
        raw_steps.append({
            "route": "/conditions",
            "proof_target": "conditions_table",
            "pasture_id": pid,
            "month_index": 6,
            "action_type": "select_row",
            "emotion": "pointing",
            "title": f"{z_jul['name'].split()[0]} (Jul)",
            "speech": (
                f"Mana Yaylov holati jadvalida {z_jul['name']}: NDVI iyundagi {z_jun['ndvi']:.2f} dan iyulda {z_jul['ndvi']:.2f} ga tushgani ko‘rinib turibdi."
                if l == "uz"
                else f"В таблице состояния видно падение NDVI в {z_jul['name']}: с {z_jun['ndvi']:.2f} в июне до {z_jul['ndvi']:.2f} в июле."
                if l == "ru"
                else f"Look at Conditions table: {z_jul['name']} dropped from NDVI {z_jun['ndvi']:.2f} in June to {z_jul['ndvi']:.2f} in July."
            ),
        })
    elif want_water and not want_elev:
        wtxt = _water_desc(z, l)
        raw_steps.append({
            "route": "/map",
            "proof_target": "map_water",
            "pasture_id": pid,
            "month_index": eff_month,
            "map_mode": "focus_zone",
            "emotion": "pointing",
            "title": f"{z['name'].split()[0]} · Water",
            "speech": (
                f"3D xaritada {z['name']} suv kartasiga ishora qilyapman: eng yaqin manba — {wtxt}."
                if l == "uz"
                else f"Показываю на 3D-карте блок воды для {z['name']}: ближайший источник — {wtxt}."
                if l == "ru"
                else f"Pointing to the Water card on 3D Map for {z['name']}: nearest source is {wtxt}."
            ),
        })
    else:
        target_pid = digest["max_elev_id"] if want_high else (digest["min_elev_id"] if want_low else (digest["lush_id"] if want_best else (digest["arid_id"] if want_worst else pid)))
        zt = _zone_snapshot(target_pid, eff_month)
        elev_str = f"{zt['elevation_m']:,}"
        wtxt = _water_desc(zt, l)
        raw_steps.append({
            "route": "/map",
            "proof_target": "map_elevation" if (want_elev or want_high or want_low) else "map_ndvi",
            "pasture_id": target_pid,
            "month_index": eff_month,
            "map_mode": "focus_zone",
            "emotion": "pointing",
            "title": f"{zt['name'].split()[0]} · {zt['elevation_m']:,} m",
            "speech": (
                f"Mana 3D xaritada {zt['name']}: balandligi {elev_str} metr, NDVI {zt['ndvi']:.2f}, suv — {wtxt}."
                if l == "uz"
                else f"Открываю {zt['name']} на 3D-карте: высота {elev_str} м, NDVI {zt['ndvi']:.2f}, вода — {wtxt}."
                if l == "ru"
                else f"Here is {zt['name']} on the 3D Map: elevation is {elev_str} m, NDVI {zt['ndvi']:.2f}, water: {wtxt}."
            ),
        })

    sanitized = [
        s
        for idx, rs in enumerate(raw_steps[:5])
        if (s := _sanitize_qa_step(rs, idx, l, pid, eff_month, heads, lt)) is not None
    ]
    if not sanitized:
        fallback = _sanitize_qa_step(
            {
                "route": "/map",
                "proof_target": "map_overview",
                "pasture_id": pid,
                "month_index": eff_month,
                "map_mode": "focus_zone",
                "speech": f"{z['name']} ({z['elevation_m']:,} m, NDVI {z['ndvi']:.2f})",
            },
            0,
            l,
            pid,
            eff_month,
            heads,
            lt,
        )
        if fallback:
            sanitized.append(fallback)
    return {
        "ok": True,
        "source": "dataset_visual_fallback",
        "lang": l,
        "summary_line": sanitized[-1]["speech"] if want_settings and len(sanitized) > 1 else (sanitized[0]["speech"] if sanitized else ""),
        "steps": sanitized,
    }


async def answer_visual_question(
    question: str,
    lang: str = "en",
    current_route: str = "/",
    selected_pasture: str = "nuratau_piedmont",
    month_index: int = 4,
    livestock_type: str = "sheep_goat",
    head_count: int = 350,
    llm_override: Any = None,
) -> dict[str, Any]:
    """Answer simple OR complex questions with 1-5 synchronized UI visual proof steps + verified telemetry."""
    l = (lang or "en").strip().lower()[:2]
    if l not in ("uz", "ru", "en"):
        l = "en"
    eff_month = _parse_month_from_question(question, month_index)
    pids = _detect_pastures_from_question(question, selected_pasture)
    default_pid = pids[0]
    heads, lt = _parse_head_and_livestock(question, head_count, livestock_type)
    q_low = (question or "").lower()

    llm = llm_override or build_llm()
    if getattr(llm, "name", "") == "mock" or not getattr(llm, "configured", False):
        return build_visual_answer_fallback(question, l, default_pid, eff_month, lt, heads)

    digest = _telemetry_digest()
    facts_lines: list[str] = []
    for p in store.active.pastures:
        z = _zone_snapshot(p["id"], eff_month)
        z_jul = _zone_snapshot(p["id"], 6)
        nw = z.get("nearest_water")
        wshort = f"{nw['name']} {nw['distance_km']}km ({nw.get('seasonality', nw.get('status'))})" if isinstance(nw, dict) else "dry_only/no_potable"
        facts_lines.append(
            f"{p['id']} | {p['name']} ({p['province']}) | elev={p['elevation_m']}m | ndvi_cur={z['ndvi']:.2f} | ndvi_jul={z_jul['ndvi']:.2f} | water={wshort}"
        )

    want_migration = any(
        k in q_low
        for k in (
            "qayerga ko",
            "ko‘chish marshrut",
            "ko'chish marshrut",
            "marshrut",
            "migrat",
            "where to move",
            "relocat",
            "куда перег",
            "перегон",
        )
    )
    want_grazing = (not want_migration) and _is_grazing_calc_question(q_low)
    want_fire = any(k in q_low for k in ("yong", "fire", "пожар", "firms"))

    focus_sim: dict[str, Any] | None = None
    live_sim_block = ""
    herd_note = ""
    if want_migration:
        mig = store.active.compute_migration_routes(default_pid, month_index=eff_month, livestock_type=lt, head_count=heads, limit=2)
        if mig.get("routes"):
            top_r = mig["routes"][0]
            live_sim_block = (
                f"- SMART MIGRATION FROM ({default_pid}, {heads:,} {lt}, month={mig['month_label']}): "
                f"best_dest={top_r['pasture_id']} ({top_r['pasture_name']}) | distance_km={top_r['distance_km']} | "
                f"travel_days={top_r['travel_days']} | dest_sustainable_days={top_r['dest_sustainable_days']} | water={top_r['water_name']}\n"
            )
    elif want_grazing:
        focus_sim = store.active.simulate_grazing(default_pid, livestock_type=lt, head_count=heads, month_index=eff_month)
        sched_txt = ", ".join(
            f"{x['name']}={x['sustainable_days']}d ({x['exact_hours']}h)" for x in (focus_sim.get("rotation_schedule") or [])
        ) or "none"
        excl_txt = ", ".join(
            f"{x['name']}=0 full days ({x['exact_hours']}h, {round(x['usable_forage_kg']):,} kg)"
            for x in (focus_sim.get("excluded_paddocks") or [])
        ) or "none"
        live_sim_block = (
            f"- LIVE GRAZING CALC FOR ({default_pid}, month_idx={eff_month} {focus_sim['month_label']}, {heads:,} {lt}): "
            f"usable_forage_kg={round(focus_sim['usable_forage_kg']):,} kg | daily_demand_kg={round(focus_sim['daily_forage_demand_kg']):,} kg/day | "
            f"total_sustainable_days={focus_sim['total_sustainable_days']} | exact_days={focus_sim['total_usable_exact_days']} | "
            f"exact_hours={focus_sim['total_usable_exact_hours']} | rotation=[{sched_txt}] | excluded_zero_day_paddocks=[{excl_txt}]\n"
        )
        herd_note = f" | Herd: {heads} {lt}"

    proof_keys = ", ".join(PROOF_TARGETS.keys())
    lang_name = "Uzbek (Latin script)" if l == "uz" else "Russian" if l == "ru" else "English"
    prompt = (
        f"You are NURA, an embodied 3D robot guide inside AgroPulse Uzbekistan.\n"
        f"Answer the visitor's question in {lang_name} using 1 to 5 CHOREOGRAPHED VISUAL PROOF STEPS so the user sees every exact card/panel live on screen!\n"
        f"User Question: {question[:600]}\n"
        f"Current page: {current_route} | Detected zone: {default_pid} | Month idx: {eff_month}{herd_note}\n\n"
        f"EXTREMES & GROUND TRUTH:\n"
        f"- Highest elevation: chimgan_bostanliq (2,180 m); Lowest: aralkum_saxaul (62 m)\n"
        f"- Highest NDVI (May): boysun_mountains (0.74), zaamin_alpine (0.72)\n"
        f"- Driest / lowest NDVI (May): aralkum_saxaul (0.25), central_kyzylkum (0.29), ustyurt_muynak (0.31)\n"
        f"- Steepest Jun->Jul drop: nuratau_piedmont (-0.14), dehqonobod_uplands (-0.14), ohangaron_foothills (-0.14)\n"
        f"- Dry-water-only zones (no potable well): aidar_arnasay, guzor_steppe, aralkum_saxaul\n"
        f"{live_sim_block}\n"
        f"{SITE_FEATURE_CATALOG}\n\n"
        f"ALL 24 PASTURE FACTS (month_idx={eff_month}):\n" + "\n".join(facts_lines) + "\n\n"
        f"VALID proof_target KEYS:\n{proof_keys}\n"
        f"STRICT RULES:\n"
        f"1. Simple single-metric questions -> 1 step; multi-part or 'all features/details in settings/hub' questions -> 3 to 5 sequential proof_target steps highlighting each card one by one (e.g., for /settings use settings_lang, settings_graphics, settings_ai, settings_offline, settings_voice).\n"
        f"2. NEVER invent numbers. Do NOT emit /planner steps unless the user explicitly asked about herd grazing duration, feed days, or rotation.\n"
        f"3. NEVER praise dry desert zones (Ustyurt, Aralkum, Kyzylkum) as healthy/lush.\n"
        f"4. For NASA FIRMS wildfire hotspots on /map, ALWAYS use proof_target='map_firms' and map_mode='firms'. For migration routes, ALWAYS use proof_target='map_migration' and map_mode='migration'.\n"
        f"5. For /settings, NEVER output vendor words (Gemini, Fish, Muxlisa, Edge, Leyla) — refer only to Madina/Ava/Svetlana, Emma, and Kore.\n"
        f"6. Spoken style ONLY (12 to 36 words per step, ZERO markdown asterisks/bullets).\n"
        f"7. Return STRICT JSON ONLY:\n"
        f'{{"summary_line":"short summary","steps":[{{"proof_target":"map_elevation","route":"/map","pasture_id":"zaamin_alpine","compare_target_id":"","month_index":4,"head_count":350,"livestock_type":"sheep_goat","map_mode":"focus_zone","hub_tab":"","lab_scene":"","title":"Zaamin 1,940 m","speech":"...","emotion":"pointing"}}]}}'
    )

    fallback = build_visual_answer_fallback(question, l, default_pid, eff_month, lt, heads)

    try:
        res = await asyncio.wait_for(
            llm.complete([{"role": "user", "content": prompt}], tools=[]),
            timeout=18.0,
        )
        parsed = _extract_json_block(res.content)
        if not parsed or not isinstance(parsed.get("steps"), list):
            return fallback

        sanitized: list[dict[str, Any]] = []
        for raw_step in parsed["steps"][:5]:
            if not isinstance(raw_step, dict):
                continue
            cs = _sanitize_qa_step(raw_step, len(sanitized), l, default_pid, eff_month, heads, lt)
            if cs and _is_factually_sane(cs["speech"], digest):
                sanitized.append(cs)
        if not sanitized:
            return fallback

        # Guard against unsolicited /planner steps, missing FIRMS/migration map_mode, and misread grazing numbers
        if not want_grazing and not want_migration:
            filtered = [s for s in sanitized if s["route"] != "/planner"]
            if not filtered:
                return fallback
            sanitized = filtered
        if want_fire and not any(s["route"] == "/map" and s["map_mode"] == "firms" for s in sanitized):
            return fallback
        if want_migration and not any(s["route"] == "/map" and s["map_mode"] == "migration" for s in sanitized):
            return fallback
        if want_grazing and focus_sim is not None and any(s["route"] == "/planner" for s in sanitized):
            pl_txt = " ".join(s["speech"].lower() for s in sanitized if s["route"] == "/planner")
            exp_days = int(focus_sim["total_sustainable_days"])
            if exp_days == 0 and not re.search(r"\b(0|nol|ноль|zero)\b", pl_txt):
                return fallback
            if focus_sim["usable_forage_kg"] >= 500_000 and re.search(r"\b82\s*(?:ming|000|тыс|k)\b", pl_txt):
                return fallback
            if "ustyurt" in q_low and exp_days == 2 and not re.search(r"\b(2\s*(?:to[‘']liq\s*)?kun|ikki\s*(?:to[‘']liq\s*)?kun|2\s*(?:full\s*)?day|два|2\s*дн)", pl_txt):
                return fallback

        # Enforce thoroughness for hard Settings/Compare queries if Gemini cut corners
        want_settings_all = any(k in q_low for k in ("setting", "sozlam", "настрой")) and any(k in q_low for k in ("barcha", "hamma", "all", "все", "detal", "funksi"))
        if want_settings_all and sum(1 for s in sanitized if s["route"] == "/settings") < 4:
            return fallback
        if any(k in q_low for k in ("eng baland", "highest", "самая высок")) and any(k in q_low for k in ("eng past", "lowest", "самая низк")):
            joined = " ".join(s["pasture_id"] + " " + s["compare_target_id"] for s in sanitized)
            if "chimgan_bostanliq" not in joined or "aralkum_saxaul" not in joined:
                return fallback

        summary = _short_speech(str(parsed.get("summary_line") or sanitized[0]["speech"]), 30)
        if any(s["route"] == "/settings" for s in sanitized):
            summary = _scrub_settings_vendor_terms(summary)
        return {
            "ok": True,
            "source": "gemini",
            "model": getattr(llm, "model", ""),
            "lang": l,
            "summary_line": summary,
            "steps": sanitized,
        }
    except Exception:
        return fallback
