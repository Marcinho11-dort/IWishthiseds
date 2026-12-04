"""Typed AgroPulse action registry: navigation across all pages, field 360, economics, and pasture tools."""
from __future__ import annotations

from typing import Any

from . import innovation, knowledge
from .pasture import PastureDataset, PastureError, store

ROUTES = {
    "home": "/",
    "conditions": "/conditions",
    "map": "/map",
    "lab": "/lab",
    "vision": "/vision",
    "hub": "/hub",
    "field": "/field",
    "planner": "/planner",
    "compare": "/compare",
    "sources": "/sources",
    "settings": "/settings",
    "about": "/about",
    "admin": "/admin",
}

HUB_TABS = (
    "vf",
    "fire",
    "timemachine",
    "offline",
    "roi",
    "carbon",
    "insurance",
    "nutrition",
    "dust",
    "alerts",
    "data",
)

ROUTE_ALIASES = {
    "": "home",
    "landing": "home",
    "overview": "home",
    "start": "home",
    "atlas": "map",
    "3d map": "map",
    "explore": "map",
    "3d lab": "lab",
    "science lab": "lab",
    "soil": "lab",
    "roots": "lab",
    "diorama": "lab",
    "satellite": "lab",
    "transhumance": "lab",
    "vision": "vision",
    "photo": "vision",
    "camera": "vision",
    "doctor": "vision",
    "vision doctor": "vision",
    "quadrat": "vision",
    "hub": "hub",
    "innovation": "hub",
    "climate": "hub",
    "carbon": "hub",
    "vcu": "hub",
    "verra": "hub",
    "insurance": "hub",
    "ibli": "hub",
    "ration": "hub",
    "nutrition": "hub",
    "methane": "hub",
    "dust": "hub",
    "saxaul": "hub",
    "restoration": "hub",
    "telegram": "hub",
    "alerts": "hub",
    "shepherd": "hub",
    "360": "field",
    "street": "field",
    "geoguessr": "field",
    "challenge": "field",
    "economics": "planner",
    "simulator": "planner",
    "plan": "planner",
    "calculator": "planner",
    "comparison": "compare",
    "ranking": "compare",
    "ministry": "compare",
    "data": "sources",
    "upload": "sources",
    "dataset": "sources",
    "methodology": "about",
    "methods": "about",
    "help": "about",
    "conditions": "conditions",
    "holat": "conditions",
    "состояние": "conditions",
    "settings": "settings",
    "sozlamalar": "settings",
    "настройки": "settings",
    "admin": "admin",
    "owner": "admin",
    "boshqaruv": "admin",
    "админ": "admin",
}

LIVESTOCK_ALIASES = {
    "sheep": "sheep_goat",
    "goat": "sheep_goat",
    "goats": "sheep_goat",
    "sheep_goat": "sheep_goat",
    "karakul": "sheep_goat",
    "cattle": "cattle",
    "cow": "cattle",
    "cows": "cattle",
    "dairy": "cattle",
    "beef": "cattle",
    "horse": "horse",
    "horses": "horse",
}

ACTIONS: dict[str, dict[str, Any]] = {
    "navigate": {
        "kind": "ui",
        "implemented": True,
        "description": "Navigate immediately to any website page: home, conditions, map, lab, vision, hub, field, planner, compare, sources, settings, about, or admin.",
        "parameters": {
            "type": "object",
            "properties": {"route": {"type": "string"}},
            "required": ["route"],
        },
    },
    "openConditions": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Open the Pasture Conditions & Field Notebook page (/conditions) for a selected pasture and optional month (0=Jan .. 11=Dec) to inspect NDVI drops, water availability, and field check form.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "month_index": {"type": "integer"},
            },
        },
    },
    "openVisionView": {
        "kind": "ui",
        "implemented": True,
        "description": "Open Vision Doctor (/vision) on a specific quadrat inspection view ('original', 'heatmap', or 'wipe') and optional pasture.",
        "parameters": {
            "type": "object",
            "properties": {
                "view": {"type": "string", "enum": ["original", "heatmap", "wipe"]},
                "pasture": {"type": "string"},
            },
            "required": ["view"],
        },
    },
    "inspectWaterSource": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Inspect drinking water sources, dry-well warnings, distance origin (centroid straight-line), seasonality, and observation date for a pasture.",
        "parameters": {
            "type": "object",
            "properties": {"pasture": {"type": "string"}},
        },
    },
    "openHubTab": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Open the Climate & Herd Innovation Hub (/hub) directly on any of its 11 tabs: 'vf', 'fire', 'timemachine', 'offline', 'roi', 'carbon', 'insurance', 'nutrition', 'dust', 'alerts', or 'data'.",
        "parameters": {
            "type": "object",
            "properties": {
                "tab": {"type": "string", "enum": list(HUB_TABS)},
                "pasture": {"type": "string"},
            },
            "required": ["tab"],
        },
    },
    "checkHeatStressAndGrowth": {
        "kind": "async_server",
        "implemented": True,
        "description": "Fetch live hourly Livestock Heat Stress (THI), optimal dawn/night grazing window, and 7-day Growing Degree Days (GDD) daily grass regrowth rate (kg DM/ha/day).",
        "parameters": {
            "type": "object",
            "properties": {"pasture": {"type": "string"}},
        },
    },
    "calculateCarbonCredits": {
        "kind": "server",
        "implemented": True,
        "description": "Calculate 10-year Verra VM0032 soil organic carbon sequestration (tCO2e) and net carbon credit revenue for an Uzbekistan pasture.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "area_ha": {"type": "number"},
                "years": {"type": "integer"},
                "carbon_price_usd": {"type": "number"},
                "management": {"type": "string", "enum": ["rotational_4paddock", "regenerative_holistic", "saxaul_silvopasture"]},
            },
        },
    },
    "simulateDroughtInsurance": {
        "kind": "async_server",
        "implemented": True,
        "description": "Simulate Uzbekistan IBLI (Index-Based Livestock Insurance) satellite drought trigger, premium, and automatic hay-rescue payout.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "livestock_type": {"type": "string", "enum": ["sheep_goat", "cattle", "horse"]},
                "head_count": {"type": "integer"},
                "strike_drop_pct": {"type": "number"},
                "simulated_drought_shock_pct": {"type": "number"},
            },
        },
    },
    "optimizeHerdRation": {
        "kind": "server",
        "implemented": True,
        "description": "Compute seasonal pasture Crude Protein & Energy deficit, optimal Uzbek local feed supplement ration (cottonseed cake, alfalfa, barley), cost, and enteric methane reduction.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "ewes": {"type": "integer"},
                "lambs": {"type": "integer"},
                "cattle": {"type": "integer"},
                "month_index": {"type": "integer"},
            },
        },
    },
    "checkDustAndRestoration": {
        "kind": "async_server",
        "implemented": True,
        "description": "Fetch live Open-Meteo 72h dust storm concentration (ug/m3) + NASA POWER wind/wetness and design a Saxaul/Izen phytomelioration seed mix.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "degraded_ha": {"type": "number"},
            },
        },
    },
    "openLabScene": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Open the 3D Science Lab (/lab) on a specific interactive 3D simulator: 'soil' (Living Soil & Roots Cube), 'rotation' (120-day Diorama), 'satellite' (Exploded NDVI Stack), or 'transhumance' (Vertical Mountain Migration).",
        "parameters": {
            "type": "object",
            "properties": {
                "scene": {"type": "string", "enum": ["soil", "rotation", "satellite", "transhumance"]},
                "pasture": {"type": "string"},
            },
            "required": ["scene"],
        },
    },
    "focusPasture": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Select an Uzbekistan pasture zone and optionally open the 3D Map or keep the current page focused on it.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "month_index": {"type": "integer"},
                "open_map": {"type": "boolean"},
            },
            "required": ["pasture"],
        },
    },
    "openFieldView": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Open the 360° 3D Field Explorer (or Steppe GeoGuessr Challenge mode) for any Uzbekistan pasture.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "mode": {"type": "string", "enum": ["roam", "challenge"]},
            },
        },
    },
    "simulateGrazing": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Compute sustainable carrying capacity days, overgrazing alert, and Paddock A->B->C->D rotation schedule.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "livestock_type": {"type": "string", "enum": ["sheep_goat", "cattle", "horse"]},
                "head_count": {"type": "integer"},
                "month_index": {"type": "integer"},
                "open_planner": {"type": "boolean"},
            },
            "required": ["pasture"],
        },
    },
    "calculateEconomics": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Compute Pasture Economics & Feed Cost savings (USD & UZS) from rotational grazing vs bought hay.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture": {"type": "string"},
                "livestock_type": {"type": "string", "enum": ["sheep_goat", "cattle", "horse"]},
                "head_count": {"type": "integer"},
                "month_index": {"type": "integer"},
            },
            "required": ["pasture"],
        },
    },
    "checkSoilWeather": {
        "kind": "async_server",
        "implemented": True,
        "description": "Fetch live Open-Meteo volumetric soil moisture (0-7cm, 7-28cm), FAO ET0 evapotranspiration, and 5-day rain forecast.",
        "parameters": {
            "type": "object",
            "properties": {"pasture": {"type": "string"}},
            "required": ["pasture"],
        },
    },
    "comparePastures": {
        "kind": "hybrid",
        "implemented": True,
        "description": "Open the Compare & Ranking page comparing two Uzbekistan pastures side-by-side.",
        "parameters": {
            "type": "object",
            "properties": {
                "pasture_a": {"type": "string"},
                "pasture_b": {"type": "string"},
                "month_index": {"type": "integer"},
            },
            "required": ["pasture_a", "pasture_b"],
        },
    },
    "rankPastures": {
        "kind": "server",
        "implemented": True,
        "description": "Rank Uzbekistan pastures by NDVI health, usable forage biomass, or degradation pressure.",
        "parameters": {
            "type": "object",
            "properties": {
                "metric": {"type": "string", "enum": ["ndvi", "forage", "degradation"]},
                "order": {"type": "string", "enum": ["best", "worst"]},
                "month_index": {"type": "integer"},
                "limit": {"type": "integer"},
            },
        },
    },
    "setSeasonMonth": {
        "kind": "ui",
        "implemented": True,
        "description": "Switch the active seasonal month across maps and planners (0=Jan .. 11=Dec or month name).",
        "parameters": {
            "type": "object",
            "properties": {"month": {"type": "string"}},
            "required": ["month"],
        },
    },
    "setRoleMode": {
        "kind": "ui",
        "implemented": True,
        "description": "Switch active perspective between pastoralist and ministry.",
        "parameters": {
            "type": "object",
            "properties": {"role": {"type": "string", "enum": ["pastoralist", "ministry"]}},
            "required": ["role"],
        },
    },
    "exportPassport": {
        "kind": "ui",
        "implemented": True,
        "description": "Download the Pasture Passport report as HTML or Markdown.",
        "parameters": {
            "type": "object",
            "properties": {"format": {"type": "string", "enum": ["html", "md"]}},
        },
    },
    "searchKnowledge": {
        "kind": "server",
        "implemented": True,
        "description": "Search approved documentation covering all pages, region profiles, economics formulas, Field 360°, and data provenance.",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string"}},
            "required": ["query"],
        },
    },
}


def tool_specs() -> list[dict]:
    return [
        {"type": "function", "function": {"name": n, "description": a["description"], "parameters": a["parameters"]}}
        for n, a in ACTIONS.items()
        if a["implemented"]
    ]


def _parse_month(val: Any, ds: PastureDataset, default_idx: int) -> int:
    if isinstance(val, int):
        return ds.clamp_month(val)
    s = str(val or "").strip().lower()
    if s.isdigit():
        return ds.clamp_month(int(s))
    for idx, m in enumerate(ds.months):
        if s.startswith(m.lower()):
            return idx
    return ds.clamp_month(default_idx)


def validate(name: str, args: dict, ds: PastureDataset, ctx: dict) -> dict:
    if name not in ACTIONS:
        return {"ok": False, "error": "unsupported_action", "message": f"Unknown tool: {name}"}
    cur_pasture = str(ctx.get("selected_pasture") or (ds.pastures[0]["id"] if ds.pastures else ""))
    cur_month = int(ctx.get("month_index", ds.default_month_index))
    out = dict(args)

    if name == "navigate":
        raw_route = str(args.get("route") or "").strip().lower().lstrip("/")
        norm = ROUTES.get(raw_route) and raw_route or ROUTE_ALIASES.get(raw_route, "")
        if not norm or norm not in ROUTES:
            return {"ok": False, "error": "invalid_route", "message": f"Choose one of: {', '.join(ROUTES.keys())}."}
        out["route"] = norm
        out["path"] = ROUTES[norm]
    elif name == "focusPasture":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
            out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
            out["open_map"] = bool(args.get("open_map", True))
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "openFieldView":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
            out["mode"] = "challenge" if args.get("mode") == "challenge" else "roam"
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "openLabScene":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            sc = str(args.get("scene") or "soil").lower()
            out["scene"] = sc if sc in ("soil", "rotation", "satellite", "transhumance") else "soil"
            out["pasture"] = p["id"]
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "openConditions":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
            if args.get("month_index") is not None:
                out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "openVisionView":
        vw = str(args.get("view") or "original").lower()
        out["view"] = vw if vw in ("original", "heatmap", "wipe") else "original"
        if args.get("pasture"):
            try:
                p = ds.resolve_pasture(str(args.get("pasture")))
                out["pasture"] = p["id"]
            except PastureError as e:
                return {"ok": False, "error": e.code, "message": e.message}
    elif name == "inspectWaterSource":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "openHubTab":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            tb = str(args.get("tab") or "vf").lower()
            out["tab"] = tb if tb in HUB_TABS else "vf"
            out["pasture"] = p["id"]
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "checkHeatStressAndGrowth":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "calculateCarbonCredits":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
            if args.get("area_ha"):
                out["area_ha"] = float(args["area_ha"])
            out["years"] = max(1, min(20, int(args.get("years") or 10)))
            out["carbon_price_usd"] = max(5.0, min(120.0, float(args.get("carbon_price_usd") or 24.0)))
            out["management"] = str(args.get("management") or "rotational_4paddock")
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "simulateDroughtInsurance":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            lt_raw = str(args.get("livestock_type") or ctx.get("livestock_type") or "sheep_goat").lower()
            out["pasture"] = p["id"]
            out["livestock_type"] = LIVESTOCK_ALIASES.get(lt_raw, "sheep_goat")
            out["head_count"] = max(10, min(20000, int(args.get("head_count") or ctx.get("head_count") or 350)))
            out["strike_drop_pct"] = max(5.0, min(60.0, float(args.get("strike_drop_pct") or 22.0)))
            out["simulated_drought_shock_pct"] = max(0.0, min(55.0, float(args.get("simulated_drought_shock_pct") or 0.0)))
            out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "optimizeHerdRation":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
            out["ewes"] = max(0, min(15000, int(args.get("ewes") if args.get("ewes") is not None else 200)))
            out["lambs"] = max(0, min(15000, int(args.get("lambs") if args.get("lambs") is not None else 120)))
            out["cattle"] = max(0, min(5000, int(args.get("cattle") if args.get("cattle") is not None else 25)))
            out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "checkDustAndRestoration":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
            out["degraded_ha"] = max(5.0, min(50000.0, float(args.get("degraded_ha") or 150.0)))
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name in ("simulateGrazing", "calculateEconomics"):
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            lt_raw = str(args.get("livestock_type") or ctx.get("livestock_type") or "sheep_goat").lower()
            out["pasture"] = p["id"]
            out["livestock_type"] = LIVESTOCK_ALIASES.get(lt_raw, "sheep_goat")
            out["head_count"] = max(10, min(20000, int(args.get("head_count") or ctx.get("head_count") or 350)))
            out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
            out["open_planner"] = bool(args.get("open_planner", False))
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "checkSoilWeather":
        try:
            p = ds.resolve_pasture(str(args.get("pasture") or cur_pasture))
            out["pasture"] = p["id"]
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "comparePastures":
        try:
            pa = ds.resolve_pasture(str(args.get("pasture_a") or cur_pasture))
            pb = ds.resolve_pasture(str(args.get("pasture_b") or ""))
            out["pasture_a"] = pa["id"]
            out["pasture_b"] = pb["id"]
            out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
        except PastureError as e:
            return {"ok": False, "error": e.code, "message": e.message}
    elif name == "rankPastures":
        out["metric"] = args.get("metric") if args.get("metric") in ("ndvi", "forage", "degradation") else "ndvi"
        out["order"] = args.get("order") if args.get("order") in ("best", "worst") else "best"
        out["month_index"] = _parse_month(args.get("month_index"), ds, cur_month)
        out["limit"] = max(1, min(12, int(args.get("limit") or 5)))
    elif name == "setSeasonMonth":
        mi = _parse_month(args.get("month"), ds, cur_month)
        out["month_index"] = mi
        out["month_label"] = ds.months[mi]
    elif name == "setRoleMode":
        r = str(args.get("role") or "pastoralist").lower()
        out["role"] = "ministry" if r in ("ministry", "inspector", "government") else "pastoralist"
    elif name == "exportPassport":
        f = str(args.get("format") or "html").lower()
        out["format"] = "md" if f == "md" else "html"
    elif name == "searchKnowledge":
        q = str(args.get("query") or "").strip()
        if not q:
            return {"ok": False, "error": "empty_query", "message": "Provide a search question."}
        out["query"] = q

    return {"ok": True, "args": out}


def run_server_side(name: str, args: dict, ds: PastureDataset) -> dict:
    if name == "focusPasture":
        return ds.pasture_snapshot(args["pasture"], args.get("month_index"))
    if name == "openLabScene":
        snap = ds.pasture_snapshot(args["pasture"])
        return {**snap, "scene": args["scene"]}
    if name == "openConditions":
        return ds.pasture_snapshot(args["pasture"], args.get("month_index"))
    if name == "inspectWaterSource":
        p = ds.resolve_pasture(args["pasture"])
        w = ds.water_assessment(p)
        return {"ok": True, "pasture_id": p["id"], "name": p["name"], **w}
    if name == "openHubTab":
        snap = ds.pasture_snapshot(args["pasture"])
        return {**snap, "tab": args["tab"]}
    if name == "calculateCarbonCredits":
        return innovation.calculate_carbon_credits(
            args["pasture"], args.get("area_ha"), args.get("years", 10), args.get("carbon_price_usd", 24.0), args.get("management", "rotational_4paddock")
        )
    if name == "optimizeHerdRation":
        return innovation.optimize_herd_ration(
            args["pasture"], args.get("ewes", 200), args.get("lambs", 120), args.get("cattle", 25), args.get("month_index")
        )
    if name == "openFieldView":
        return ds.field_waypoints(args["pasture"])
    if name == "simulateGrazing":
        return ds.simulate_grazing(args["pasture"], args["livestock_type"], args["head_count"], args.get("month_index"))
    if name == "calculateEconomics":
        return ds.economics_analysis(args["pasture"], args["livestock_type"], args["head_count"], args.get("month_index"))
    if name == "comparePastures":
        return ds.compare_pastures(args["pasture_a"], args["pasture_b"], args.get("month_index"))
    if name == "rankPastures":
        return ds.rank_pastures(args["metric"], args["order"], args.get("month_index"), args["limit"])
    if name == "searchKnowledge":
        hits = knowledge.search(args["query"], 3)
        return {"ok": True, "found": bool(hits), "hits": hits}
    return {"ok": False, "error": "unknown_tool", "message": name}


async def run_async_server_side(name: str, args: dict) -> dict:
    if name == "checkSoilWeather":
        return await store.get_live_soil_weather(args["pasture"])
    if name == "simulateDroughtInsurance":
        return await innovation.simulate_drought_insurance(
            args["pasture"],
            args.get("livestock_type", "sheep_goat"),
            args.get("head_count", 350),
            args.get("month_index"),
            args.get("strike_drop_pct", 22.0),
            args.get("simulated_drought_shock_pct", 0.0),
        )
    if name == "checkDustAndRestoration":
        return await innovation.get_dust_and_restoration(args["pasture"], args.get("degraded_ha", 150.0))
    if name == "checkHeatStressAndGrowth":
        return await innovation.get_thi_and_gdd_forecast(args["pasture"])
    return {"ok": False, "error": "unknown_async_tool", "message": name}
