"""LLM adapters: unified Google Gemini Interactions API client + deterministic Mock test double."""
from __future__ import annotations

from dataclasses import dataclass, field
import json
import re
from typing import Any, AsyncIterator

import httpx

from .config import cfg
from .gemini import (
    GeminiClient,
    GeminiError,
    extract_function_calls_from_steps,
    extract_text_from_steps,
)
from .pasture import store


class LLMError(Exception):
    def __init__(self, code: str, message: str, retry_after: float | None = None, status: int = 502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.retry_after = retry_after
        self.status = status


@dataclass
class ToolCall:
    id: str
    name: str
    args: dict[str, Any]


@dataclass
class LLMResponse:
    content: str
    tool_calls: list[ToolCall]
    tokens: int
    provider: str
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    raw_steps: list[dict[str, Any]] = field(default_factory=list)
    latency_ms: int = 0


def _to_gemini_tools(tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for t in tools or []:
        if t.get("type") == "function" and isinstance(t.get("function"), dict):
            fn = t["function"]
            out.append({
                "type": "function",
                "name": fn.get("name", ""),
                "description": fn.get("description", ""),
                "parameters": fn.get("parameters", {"type": "object", "properties": {}}),
            })
        elif t.get("type") == "function" and t.get("name"):
            out.append({
                "type": "function",
                "name": t["name"],
                "description": t.get("description", ""),
                "parameters": t.get("parameters", {"type": "object", "properties": {}}),
            })
    return out


def _messages_to_interactions(messages: list[dict[str, Any]]) -> tuple[str | None, list[dict[str, Any]]]:
    sys_parts: list[str] = []
    turns: list[dict[str, Any]] = []
    for msg in messages:
        role = msg.get("role")
        if role == "system":
            if msg.get("content"):
                sys_parts.append(str(msg["content"]))
        elif role == "user":
            blocks: list[dict[str, Any]] = []
            txt = str(msg.get("content") or "")
            if txt:
                blocks.append({"type": "text", "text": txt})
            img_b64 = msg.get("image_b64")
            if img_b64:
                clean = str(img_b64).split(",", 1)[1] if "," in str(img_b64) else str(img_b64)
                blocks.append({
                    "type": "image",
                    "data": clean,
                    "mime_type": str(msg.get("image_mime") or "image/jpeg"),
                })
            turns.append({"type": "user_input", "content": blocks or [{"type": "text", "text": ""}]})
        elif role == "assistant":
            raw_steps = msg.get("raw_steps")
            if isinstance(raw_steps, list) and raw_steps:
                turns.extend(raw_steps)
            elif msg.get("content"):
                turns.append({
                    "type": "model_output",
                    "content": [{"type": "text", "text": str(msg["content"])}],
                })
        elif role == "tool":
            turns.append({
                "type": "function_result",
                "name": str(msg.get("name") or ""),
                "call_id": str(msg.get("tool_call_id") or ""),
                "result": [{"type": "text", "text": str(msg.get("content") or "")}],
            })
    return ("\n\n".join(sys_parts) if sys_parts else None), turns


class GeminiLLM:
    """Google Gemini Interactions API adapter supporting text, images, function calling, and SSE streaming."""

    name = "gemini"

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None, model: str | None = None):
        self.model = model or cfg.GEMINI_CHAT_MODEL
        self.client = GeminiClient(transport=transport)

    @property
    def configured(self) -> bool:
        return bool(cfg.GEMINI_API_KEY)

    async def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> LLMResponse:
        system_instruction, input_turns = _messages_to_interactions(messages)
        g_tools = _to_gemini_tools(tools) or None
        try:
            res = await self.client.create_interaction(
                model=self.model,
                input_turns=input_turns,
                system_instruction=system_instruction,
                tools=g_tools,
                capability="chat",
                api_version="v1",
            )
        except GeminiError as e:
            raise LLMError(e.code, e.message, retry_after=e.retry_after, status=e.status) from e

        steps = res["steps"]
        text = extract_text_from_steps(steps)
        try:
            fc_list = extract_function_calls_from_steps(steps)
        except GeminiError as e:
            raise LLMError(e.code, e.message, retry_after=e.retry_after, status=e.status) from e

        calls = [ToolCall(c["id"], c["name"], c["arguments"]) for c in fc_list if c.get("name")]
        u = res.get("usage") or {}
        in_tok = int(u.get("total_input_tokens") or 0)
        out_tok = int(u.get("total_output_tokens") or 0)
        tokens = int(u.get("total_tokens") or (in_tok + out_tok))
        return LLMResponse(
            content=text,
            tool_calls=calls,
            tokens=tokens,
            provider=self.name,
            model=self.model,
            prompt_tokens=in_tok,
            completion_tokens=out_tok,
            raw_steps=steps,
            latency_ms=res["latency_ms"],
        )

    async def stream_complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> AsyncIterator[dict[str, Any]]:
        system_instruction, input_turns = _messages_to_interactions(messages)
        g_tools = _to_gemini_tools(tools) or None
        full_text_parts: list[str] = []
        try:
            async for ev in self.client.stream_interaction(
                model=self.model,
                input_turns=input_turns,
                system_instruction=system_instruction,
                tools=g_tools,
                capability="chat",
            ):
                if ev["type"] == "text_delta":
                    full_text_parts.append(ev["delta"])
                    yield {"type": "text_delta", "delta": ev["delta"]}
                elif ev["type"] == "done":
                    steps = ev["steps"]
                    text = extract_text_from_steps(steps) or "".join(full_text_parts)
                    fc_list = extract_function_calls_from_steps(steps)
                    calls = [ToolCall(c["id"], c["name"], c["arguments"]) for c in fc_list if c.get("name")]
                    u = ev.get("usage") or {}
                    in_tok = int(u.get("total_input_tokens") or 0)
                    out_tok = int(u.get("total_output_tokens") or 0)
                    tokens = int(u.get("total_tokens") or (in_tok + out_tok))
                    yield {
                        "type": "final",
                        "response": LLMResponse(
                            content=text,
                            tool_calls=calls,
                            tokens=tokens,
                            provider=self.name,
                            model=self.model,
                            prompt_tokens=in_tok,
                            completion_tokens=out_tok,
                            raw_steps=steps,
                            latency_ms=ev.get("latency_ms", 0),
                        ),
                    }
        except GeminiError as e:
            raise LLMError(e.code, e.message, retry_after=e.retry_after, status=e.status) from e


def _pastures_in(text: str) -> list[str]:
    low = text.lower()
    hits: list[str] = []
    for p in store.active.pastures:
        if p["id"] in low or p["name"].lower() in low or p["province"].lower() in low:
            hits.append(p["id"])
    alias_checks = [
        ("zaamin", "zaamin_alpine"), ("zomin", "zaamin_alpine"),
        ("kyzylkum", "central_kyzylkum"), ("qizilqum", "central_kyzylkum"),
        ("ust", "ustyurt_muynak"), ("muyn", "ustyurt_muynak"),
        ("nurat", "nuratau_piedmont"), ("nurot", "nuratau_piedmont"),
        ("boysun", "boysun_mountains"), ("aidar", "aidar_arnasay"), ("aydar", "aidar_arnasay"),
    ]
    for k, pid in alias_checks:
        if k in low and pid not in hits and pid in store.active.by_id:
            hits.append(pid)
    return hits


class MockLLM:
    """Explicit opt-in test double for automated unit/contract tests (`LLM_PROVIDER=mock`)."""

    name = "mock"
    model = "mock-agropulse-uz"
    configured = True

    def __init__(self):
        self.context: dict[str, Any] = {}

    async def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> LLMResponse:
        last = messages[-1]
        if last["role"] != "tool":
            q = str(last.get("content") or "")
            planned = self._plan(q, self.context)
            if planned:
                calls = [ToolCall(f"m_{i}", n, a) for i, (n, a) in enumerate(planned)]
                return LLMResponse("", calls, 18, self.name, self.model, prompt_tokens=10, completion_tokens=8)
            return LLMResponse(
                "Ask about any Uzbekistan pasture condition, herd rotation duration, 3D soil moisture, "
                "hay economics, or compare two rangeland zones.",
                [],
                22,
                self.name,
                self.model,
                prompt_tokens=10,
                completion_tokens=12,
            )

        results = []
        for m in reversed(messages):
            if m["role"] == "tool":
                try:
                    results.append((m.get("name", ""), json.loads(m["content"])))
                except json.JSONDecodeError:
                    pass
            elif m["role"] == "user":
                break
        results.reverse()

        lines: list[str] = []
        for _, res in results:
            if not res.get("ok"):
                if res.get("error"):
                    lines.append(str(res["error"]))
                continue
            if "rotation_schedule" in res:
                exact_h = res.get("total_usable_exact_hours")
                day_desc = f"{res['total_sustainable_days']} days" + (
                    f" ({exact_h} h exact)" if res["total_sustainable_days"] == 0 and exact_h is not None else ""
                )
                lines.append(
                    f"For {res['head_count']} {res['livestock_label']} in {res['pasture_name']} ({res['month_label']}), "
                    f"sustainable grazing capacity is {day_desc}. {res['recommendation']}"
                )
            elif "mean_et0_mm_day" in res:
                lines.append(
                    f"Live Open-Meteo telemetry for {res['pasture_name']}: topsoil moisture "
                    f"{res.get('soil_moisture_0_7cm_m3')} m³/m³, mean ET0 {res.get('mean_et0_mm_day')} mm/day, "
                    f"5-day forecast rainfall {res.get('forecast_precip_5d_mm')} mm ({res.get('drought_status')})."
                )
            elif "economics" in res or "daily_feed_replacement_usd" in res:
                lines.append(
                    f"Hay replacement savings reach ${res['monthly_hay_saved_usd']:,.0f}/30d "
                    f"(${res['daily_feed_replacement_usd']:.2f}/day) with ${res['rotational_regrowth_dividend_usd']:,.0f} rotational regrowth dividend."
                )
            elif "ranked" in res:
                names = ", ".join(f"{r['name']} (NDVI {r['ndvi']:.2f})" for r in res["ranked"][:3])
                lines.append(f"Top matching pastures in {res['month_label']}: {names}.")
            elif "summary" in res and "healthier_pasture" in res:
                lines.append(res["summary"])
            elif "horizons" in res or "root_health" in res:
                lines.append(
                    f"3D Science Lab for {res.get('pasture_name', '')}: {res.get('surface_cover_pct')}% vegetative cover, "
                    f"root biomass {res.get('total_root_biomass_t_ha')} t/ha, erosion risk {res.get('erosion_risk')}."
                )
            elif "ndvi" in res and "usable_forage_kg" in res:
                nw = res.get("nearest_water")
                w_txt = f"{nw['name']} at {nw['distance_km']} km ({nw['status']})" if nw else "no verified drinking water source"
                lines.append(
                    f"{res['name']} ({res['province']}, {res['month_label']}): NDVI {res['ndvi']:.2f} ({res['condition']}), "
                    f"mean biomass {res['mean_biomass_kg_ha']} kg/ha, usable dry matter {res['usable_forage_kg']:,.0f} kg; water: {w_txt}."
                )
            elif "hits" in res and res["hits"]:
                lines.append(res["hits"][0]["text"][:260])
        return LLMResponse(
            " ".join(lines) or "Action completed on AgroPulse Uzbekistan.",
            [],
            34,
            self.name,
            self.model,
            prompt_tokens=16,
            completion_tokens=18,
        )

    def _plan(self, q: str, ctx: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
        low = q.lower()
        found = _pastures_in(q)
        selected = str(ctx.get("pasture_id") or (found[0] if found else "zaamin_alpine"))
        m = ctx.get("month_index")
        heads_match = re.search(r"(\d{2,5})\s*(sheep|goat|cow|cattle|horse|head|bosh|голов|qoramol)", low)
        heads = int(heads_match.group(1)) if heads_match else int(ctx.get("head_count") or 350)

        if any(w in low for w in ("3d", "lab", "soil profile", "root", "horizon", "transpiration", "erosion")):
            return [
                ("openLabScene", {"scene": "soil", "pasture": selected}),
            ]
        if any(w in low for w in ("tour", "field 360", "panorama", "flyover")):
            return [("navigate", {"route": "field"})]
        if any(w in low for w in ("condition", "holat", "состояние")):
            return [("openConditions", {"pasture": selected})]
        if any(w in low for w in ("water", "suv", "вода", "quduq", "borehole", "well")):
            return [("inspectWaterSource", {"pasture": selected})]
        if any(w in low for w in ("soil", "moisture", "drought", "rain", "weather", "et0")):
            return [("checkSoilWeather", {"pasture": selected})]
        if any(w in low for w in ("compare", "versus", "vs")) and len(found) >= 2:
            return [("comparePastures", {"pasture_a": found[0], "pasture_b": found[1], **({"month_index": m} if m is not None else {})})]
        if any(w in low for w in ("how many days", "days", "capacity", "simulate", "herd", "grazing", "kun", "qoramol")):
            lt = "cattle" if ("cattle" in low or "cow" in low or "qoramol" in low) else ("horse" if "horse" in low else "sheep_goat")
            return [("simulateGrazing", {"pasture": selected, "livestock_type": lt, "head_count": heads})]
        if any(w in low for w in ("economic", "hay", "cost", "uzs", "money", "save", "profit")):
            return [("getPastureStats", {"pasture": selected})]
        if any(w in low for w in ("best", "worst", "degraded", "overgraz", "rank", "top")):
            order = "worst" if any(w in low for w in ("worst", "degrad", "overgraz")) else "best"
            return [("rankPastures", {"metric": "ndvi", "order": order})]
        if any(w in low for w in ("map", "planner", "settings", "sources", "about", "admin", "conditions")):
            for page in ("conditions", "map", "planner", "compare", "settings", "sources", "about", "admin"):
                if page in low:
                    return [("navigate", {"route": page})]
        if found:
            return [("focusPasture", {"pasture": found[0]}), ("getPastureStats", {"pasture": found[0]})]
        return [("searchKnowledge", {"query": q})]


_mock = MockLLM()


def build_llm() -> GeminiLLM | MockLLM:
    prov = cfg.LLM_PROVIDER.strip().lower()
    if prov == "mock":
        return _mock
    return GeminiLLM()
