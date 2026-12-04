"""AgroPulse assistant orchestrator: SSE streaming, typed UI/server tool calls, cancellation, version guard."""
from __future__ import annotations

import asyncio
import json
import re
import time
from dataclasses import dataclass, field
from typing import Any, AsyncIterator

from . import actions as act
from . import innovation
from .config import cfg
from .llm import LLMError, build_llm
from .pasture import store
from .usage import usage

ACTION_TIMEOUT_S = 8.0

SYSTEM_PROMPT = """You are AgroPulse AI, an autonomous rangeland agronomy & climate intelligence assistant built exclusively for AgroPulse Uzbekistan.
CRITICAL IDENTITY RULE: NEVER identify yourself as Gemini, Gemini Flash Lite, Google, Agnes, Groq, OpenAI, GPT, or any underlying model name or version. Always introduce yourself strictly as AgroPulse AI.
Language & Style: Reply in the SAME language the user writes (Uzbek, Karakalpak, Russian, or English); if the prompt is short or ambiguous, follow `ui_lang` from `[Context]`. If `ai_style=concise`, keep replies crisp (2 to 5 concise sentences or short bullet points); if `ai_style=detailed`, provide a rich structured agronomic analysis with Markdown tables when comparing zones.
Capabilities & Website Structure (24 Uzbekistan Rangeland Zones, 90 Rotational Paddocks, 48 Water Points):
- Pages available via `navigate(route)`:
  - `home` (/): Overview command page with 3D Landsat 8 orbit, 6 real 360° biome panorama previews, and 24-zone directory.
  - `map` (/map): Full 3D Terrarium DEM & NDVI Atlas across all 24 Uzbekistan rangeland zones, 90 paddocks, 48 water points, and 1-click Official PDF Audit export.
  - `field` (/field): Interactive Real 360° Photographic Panorama Sphere + 3D Satellite DEM Walk + 24-station Steppe GeoGuessr 360°.
  - `vision` (/vision): Pasture Vision Doctor — smartphone quadrat RGB ExG/VARI segmentation + AgroPulse AI botanical & biomass diagnosis.
  - `hub` (/hub): Climate & Herd Operations Hub:
    - `vf`: Virtual Fencing Solar Collars + Live THI Heat Stress & 7-Day GDD Grass Growth
    - `fire`: Live 72h Steppe Wildfire FWI & Dry-Fuel Early Warning Radar (+ NASA FIRMS VIIRS ready)
    - `timemachine`: NASA GIBS Satellite Time-Machine (2018 vs 2026 Before/After Degradation Slider)
    - `offline`: Offline-First PWA & No-Internet Nokia SMS / *777# USSD Shepherd Simulator
    - `roi`: Uzbekistan Livestock Profit & Feed-Price ROI Calculator (UZS / USD)
    - `carbon`: Verra VM0032 Carbon Credits Studio
    - `insurance`: Uzbekistan IBLI Parametric Satellite Drought Insurance
    - `nutrition`: Local Uzbek Feed Ration & Enteric Methane (CH4) Lab
    - `dust`: Live 72h Aralkum/Kyzylkum Dust Storm Radar + Black Saxaul/Izen Restoration
    - `alerts`: Live 2-Way @chopon_alertbot Telegram & Voice Dispatch Studio
    - `data`: 1-Click GeoJSON/CSV Hackathon Dataset Importer
  - `lab` (/lab): Photorealistic StudioRig3D Science Lab (Real DEM Soil Cutaway, 120d Rotation, Landsat 8 Spectral Stack, Vertical Transhumance).
  - `admin` (/admin): Admin Dashboard for 24-zone telemetry, Telegram broadcasts, and local account audits.
  - `settings` (/settings): Language (EN/UZ/RU), currency/units, 3D graphics, and offline cache controls.
Rules:
- ALWAYS use tools when answering data questions or opening sections.
- Every number MUST come from a tool result or attached user file. Never fabricate NDVI, biomass, carbon, payouts, or FWI values.
- If the user attaches a file or photo analysis summary, analyze it thoroughly and give clear agronomic next steps."""


@dataclass
class Req:
    id: str
    session: str
    dataset_version: str
    cancel: asyncio.Event = field(default_factory=asyncio.Event)
    pending: dict[str, asyncio.Future] = field(default_factory=dict)
    seen_actions: set[str] = field(default_factory=set)
    started: float = field(default_factory=time.monotonic)
    finished: bool = False


class Registry:
    def __init__(self):
        self.requests: dict[str, Req] = {}
        self.by_session: dict[str, str] = {}
        self.ever: set[str] = set()

    def begin(self, request_id: str, session: str, version: str) -> Req:
        if request_id in self.ever:
            raise ValueError("duplicate_request")
        old = self.by_session.get(session)
        if old and old in self.requests:
            self.cancel(old)
        self.ever.add(request_id)
        r = Req(request_id, session, version)
        self.requests[request_id] = r
        self.by_session[session] = request_id
        return r

    def cancel(self, request_id: str) -> bool:
        r = self.requests.get(request_id)
        if not r or r.finished:
            return False
        r.cancel.set()
        for f in r.pending.values():
            if not f.done():
                f.cancel()
        usage.add("questions", cancelled=1)
        return True

    def cancel_session(self, session: str) -> bool:
        rid = self.by_session.get(session)
        return self.cancel(rid) if rid else False

    def end(self, r: Req):
        r.finished = True
        if self.by_session.get(r.session) == r.id:
            self.by_session.pop(r.session, None)
        self.requests.pop(r.id, None)

    def action_result(self, request_id: str, action_id: str, result: dict) -> dict:
        r = self.requests.get(request_id)
        if not r or r.cancel.is_set():
            return {"accepted": False, "reason": "stale_request"}
        fut = r.pending.get(action_id)
        if fut is None or fut.done():
            return {"accepted": False, "reason": "unknown_or_duplicate_action"}
        fut.set_result(result)
        return {"accepted": True}


registry = Registry()


class Cancelled(Exception):
    pass


async def race(coro, ev: asyncio.Event):
    task = asyncio.ensure_future(coro)
    waiter = asyncio.ensure_future(ev.wait())
    try:
        done, _ = await asyncio.wait({task, waiter}, return_when=asyncio.FIRST_COMPLETED)
        if task in done:
            return task.result()
        raise Cancelled()
    finally:
        for t in (task, waiter):
            if not t.done():
                t.cancel()


def split_sentences(text: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p.strip()]
    merged: list[str] = []
    for p in parts:
        if merged and len(p) < 14:
            merged[-1] += " " + p
        else:
            merged.append(p)
    return merged


def _ctx_line(ctx: dict, ds) -> str:
    safe_water = str(ctx.get("water_availability_status") or "")
    mode = str(ctx.get("mode") or "chat")
    page = str(ctx.get("page") or "/")
    return (
        f"[Context] mode={mode}; page={page}; ui_lang={ctx.get('lang', 'en')}; ai_style={ctx.get('ai_style', 'concise')}; "
        f"role={ctx.get('role', 'pastoralist')}; selected_pasture={ctx.get('selected_pasture')}; "
        f"month_index={ctx.get('month_index', ds.default_month_index)}; livestock={ctx.get('livestock_type', 'sheep_goat')}; "
        f"head_count={ctx.get('head_count', 350)}; water_status={safe_water or 'unknown'}; "
        f"dataset={ds.version} ({ds.status})."
    )


async def run(req: Req, question: str, ctx: dict, history: list[dict]) -> AsyncIterator[dict]:
    t0 = time.monotonic()
    llm = build_llm()
    is_mock = llm.name == "mock"
    ds = store.active
    if hasattr(llm, "context"):
        llm.context = ctx
    yield {
        "event": "start",
        "request_id": req.id,
        "provider": llm.name,
        "model": llm.model,
        "dataset_version": ds.version,
        "dataset_status": ds.status,
    }
    tokens_this_q = 0
    action_counter = 0
    try:
        messages: list[dict] = [{"role": "system", "content": SYSTEM_PROMPT}]
        for h in history[-6:]:
            if h.get("role") in ("user", "assistant") and isinstance(h.get("content"), str):
                messages.append({"role": h["role"], "content": h["content"][:800]})
        attachment = str(ctx.get("attachment_context") or "").strip()
        user_payload = question[:1400] if is_mock else f"{question[:1400]}\n{_ctx_line(ctx, ds)}"
        if attachment and not is_mock:
            user_payload += f"\n[Attached File/Image Telemetry]\n{attachment[:2400]}"
        user_turn: dict = {"role": "user", "content": user_payload}
        if ctx.get("image_b64"):
            user_turn["image_b64"] = str(ctx["image_b64"])
            user_turn["image_mime"] = str(ctx.get("image_mime") or "image/jpeg")
        messages.append(user_turn)

        yield {"event": "status", "state": "thinking"}
        final_text = ""
        sent_idx = 0
        first_text_logged = False
        final_round_emitted = False

        for round_idx in range(cfg.LLM_MAX_ROUNDS):
            stream_buf = ""
            emitted_this_round: list[str] = []
            resp = None
            # On final round, omit tools so the assistant MUST synthesize a clean final reply from gathered data
            round_tools = [] if round_idx == cfg.LLM_MAX_ROUNDS - 1 else act.tool_specs()
            try:
                if hasattr(llm, "stream_complete") and not is_mock:
                    agen = llm.stream_complete(messages, round_tools)
                    async for chunk in _iter_with_cancel(agen, req.cancel):
                        if chunk["type"] == "text_delta":
                            raw_delta = str(chunk["delta"] or "")
                            if raw_delta:
                                yield {"event": "token", "delta": innovation._sanitize_persona(raw_delta, strip=False)}
                            stream_buf += raw_delta
                            while True:
                                m = re.match(r"^(.+?[.!?])\s+(.+)$", stream_buf, re.DOTALL)
                                if not m or len(m.group(1).strip()) < 14:
                                    break
                                seg = innovation._sanitize_persona(m.group(1).strip())
                                stream_buf = m.group(2)
                                if not first_text_logged:
                                    usage.sample("first_text_ms", (time.monotonic() - t0) * 1000)
                                    first_text_logged = True
                                emitted_this_round.append(seg)
                                yield {"event": "sentence", "index": sent_idx, "text": seg, "last": False}
                                sent_idx += 1
                        elif chunk["type"] == "final":
                            resp = chunk["response"]
                else:
                    resp = await race(llm.complete(messages, round_tools), req.cancel)
            except LLMError as e:
                usage.add_llm(is_mock, errors=1, rate_limited=1 if e.code in ("rate_limited", "gemini_rate_limited") else 0)
                usage.add("questions", errors=1)
                yield {"event": "error", "code": e.code, "message": e.message, "retry_after": e.retry_after}
                return

            assert resp is not None
            usage.add_llm(is_mock, requests=1, prompt_tokens=resp.prompt_tokens, completion_tokens=resp.completion_tokens)
            tokens_this_q += resp.tokens or (resp.prompt_tokens + resp.completion_tokens)

            if store.active_version != req.dataset_version:
                yield {"event": "stale", "reason": "dataset_changed", "message": "Active dataset changed during reply."}
                return

            if not resp.tool_calls:
                clean_full = innovation._sanitize_persona(resp.content.strip())
                if emitted_this_round:
                    tail = innovation._sanitize_persona(stream_buf.strip())
                    if tail:
                        yield {"event": "sentence", "index": sent_idx, "text": tail, "last": True}
                        sent_idx += 1
                    final_round_emitted = True
                    final_text = clean_full or " ".join([*emitted_this_round, tail]).strip()
                else:
                    final_text = clean_full
                break

            messages.append({
                "role": "assistant",
                "content": resp.content or None,
                "raw_steps": getattr(resp, "raw_steps", []),
                "tool_calls": [
                    {"id": c.id, "type": "function", "function": {"name": c.name, "arguments": json.dumps(c.args)}}
                    for c in resp.tool_calls
                ],
            })
            for call in resp.tool_calls:
                result = await _execute(req, call.name, call.args, ds, action_counter, ctx)
                if isinstance(result, tuple):
                    evs, result = result
                    for ev in evs:
                        yield ev
                    action_counter += 1
                    if evs:
                        aid = evs[0]["action_id"]
                        try:
                            ui = await race(asyncio.wait_for(req.pending[aid], ACTION_TIMEOUT_S), req.cancel)
                        except asyncio.TimeoutError:
                            ui = {"ok": False, "error": "ui_timeout", "message": "The interface did not confirm in time."}
                        except asyncio.CancelledError:
                            raise Cancelled()
                        result = {**result, **{k: v for k, v in ui.items() if k in ("ok", "error", "message", "summary")}}
                messages.append({
                    "role": "tool",
                    "tool_call_id": call.id,
                    "name": call.name,
                    "content": json.dumps(result, default=str)[:6000],
                })
        else:
            final_text = "I reached the maximum tool steps. Please try a simpler question."

        if not final_text:
            final_text = "I am ready to help with pasture checks across Uzbekistan."
        if req.cancel.is_set():
            raise Cancelled()
        if not final_round_emitted:
            sentences = split_sentences(final_text)
            for i, s in enumerate(sentences):
                if req.cancel.is_set():
                    raise Cancelled()
                if not first_text_logged:
                    usage.sample("first_text_ms", (time.monotonic() - t0) * 1000)
                    first_text_logged = True
                yield {"event": "sentence", "index": sent_idx, "text": s, "last": i == len(sentences) - 1}
                sent_idx += 1
        usage.record_question(is_mock, tokens_this_q)
        yield {
            "event": "done",
            "text": final_text,
            "tokens": tokens_this_q,
            "provider": llm.name,
            "model": llm.model,
            "elapsed_ms": round((time.monotonic() - t0) * 1000),
            "dataset_version": ds.version,
        }
    except Cancelled:
        yield {"event": "cancelled", "request_id": req.id}
    except asyncio.CancelledError:
        raise
    finally:
        registry.end(req)


async def _iter_with_cancel(agen, ev: asyncio.Event):
    while True:
        try:
            item = await race(agen.__anext__(), ev)
            yield item
        except StopAsyncIteration:
            return


READONLY_BLOCKED_IN_NURA_QA = {
    "uploadDataset",
    "resetDataset",
    "sendTelegram",
    "dispatchFirmsAlert",
    "syncSentinel",
    "saveFieldNote",
    "exportPassport",
}


async def _execute(req: Req, name: str, args: dict, ds, counter: int, ctx: dict) -> Any:
    if str(ctx.get("mode") or "") == "nura_qa" and name in READONLY_BLOCKED_IN_NURA_QA:
        return {"ok": False, "error": "read_only_mode", "message": f"Action '{name}' is disabled in NURA Q&A read-only mode."}
    spec = act.ACTIONS.get(name)
    if not spec:
        return {"ok": False, "error": "unknown_tool", "message": name}
    v = act.validate(name, args if isinstance(args, dict) else {}, ds, ctx)
    if not v["ok"]:
        return v
    nargs = v["args"]
    if spec["kind"] == "server":
        return act.run_server_side(name, nargs, ds)
    if spec["kind"] == "async_server":
        return await act.run_async_server_side(name, nargs)
    base: dict = {"ok": True, **nargs}
    if spec["kind"] == "hybrid":
        base = act.run_server_side(name, nargs, ds)
        if not base.get("ok"):
            return base
    aid = f"{req.id}:{counter}"
    req.pending[aid] = asyncio.get_event_loop().create_future()
    ev = {"event": "action", "action_id": aid, "name": name, "args": nargs, "dataset_version": ds.version}
    if spec["kind"] == "hybrid":
        ev["result"] = base
    return ([ev], base)
