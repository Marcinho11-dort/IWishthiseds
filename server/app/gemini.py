"""Shared Google Gemini Interactions API client and per-capability health tracker."""
from __future__ import annotations

import base64
import datetime as dt
import json
import time
from typing import Any, AsyncIterator

import httpx

from .config import cfg

CAPABILITIES = ("chat", "vision", "stt", "tts", "telegram")

_TTS_VOICE_MAP = {
    "uz": "Kore",
    "ru": "Charon",
    "en": "Kore",
}

_TTS_STYLE_MAP = {
    "uz": "Speak warmly, clearly, and naturally in standard Uzbek as a helpful agricultural field guide.",
    "ru": "Speak clearly, warmly, and naturally in Russian as an agricultural advisor.",
    "en": "Speak brightly, warmly, and clearly in natural English.",
}

_STT_LANG_CODES = {
    "uz": ["uz-UZ"],
    "ru": ["ru-RU"],
    "en": ["en-US"],
}


class GeminiError(Exception):
    """Structured error raised by all Gemini Interactions API calls."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        status: int = 502,
        retry_after: float | None = None,
    ):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.retry_after = retry_after

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"error": self.code, "message": self.message}
        if self.retry_after is not None:
            out["retry_after"] = self.retry_after
        return out


class CapabilityHealthRegistry:
    """Tracks configuration, last verification time, latency, and error state per AI capability."""

    def __init__(self) -> None:
        self._state: dict[str, dict[str, Any]] = {cap: {} for cap in CAPABILITIES}

    def _model_for(self, cap: str) -> str:
        if cap == "vision":
            return cfg.GEMINI_VISION_MODEL
        if cap == "stt":
            return cfg.GEMINI_STT_MODEL
        if cap == "tts":
            return cfg.GEMINI_TTS_MODEL
        return cfg.GEMINI_CHAT_MODEL

    def _provider_for(self, cap: str) -> str:
        if cap in ("chat", "telegram") and cfg.LLM_PROVIDER.strip().lower() == "mock":
            return "mock"
        if cap == "tts" and cfg.TTS_PROVIDER.strip().lower() == "mock":
            return "mock"
        return "gemini"

    def _configured_for(self, cap: str) -> bool:
        prov = self._provider_for(cap)
        if prov == "mock":
            return True
        if cap == "telegram":
            return bool(cfg.GEMINI_API_KEY and cfg.TELEGRAM_BOT_TOKEN)
        return bool(cfg.GEMINI_API_KEY)

    def record_ok(self, cap: str, model: str, latency_ms: int) -> None:
        now = dt.datetime.now(dt.timezone.utc).isoformat()
        self._state[cap] = {
            "provider": self._provider_for(cap),
            "model": model,
            "configured": self._configured_for(cap),
            "reachable": True,
            "last_verified_at": now,
            "last_ok_at": now,
            "last_error_code": None,
            "last_error": None,
            "latency_ms": latency_ms,
        }

    def record_error(
        self,
        cap: str,
        model: str,
        code: str,
        message: str,
        *,
        latency_ms: int | None = None,
        reachable: bool = True,
    ) -> None:
        now = dt.datetime.now(dt.timezone.utc).isoformat()
        prev_ok = (self._state.get(cap) or {}).get("last_ok_at")
        self._state[cap] = {
            "provider": self._provider_for(cap),
            "model": model,
            "configured": self._configured_for(cap),
            "reachable": reachable,
            "last_verified_at": now,
            "last_ok_at": prev_ok,
            "last_error_code": code,
            "last_error": message[:240],
            "latency_ms": latency_ms,
        }

    def snapshot(self) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        for cap in CAPABILITIES:
            rec = dict(self._state.get(cap) or {})
            out[cap] = {
                "provider": self._provider_for(cap),
                "model": rec.get("model") or self._model_for(cap),
                "configured": self._configured_for(cap),
                "reachable": rec.get("reachable"),
                "last_verified_at": rec.get("last_verified_at"),
                "last_ok_at": rec.get("last_ok_at"),
                "last_error_code": rec.get("last_error_code"),
                "last_error": rec.get("last_error"),
                "latency_ms": rec.get("latency_ms"),
            }
        return out


health_registry = CapabilityHealthRegistry()


def _thinking_level_for(model: str) -> str:
    low = (model or "").lower()
    if "3.5" in low or "flash-lite" in low:
        return "minimal"
    return "low"


def _parse_retry_after(headers: httpx.Headers) -> float | None:
    raw = headers.get("retry-after")
    if not raw:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def _extract_error_message(body_text: str) -> str:
    try:
        data = json.loads(body_text)
        if isinstance(data, dict):
            err = data.get("error")
            if isinstance(err, dict) and err.get("message"):
                return str(err["message"])
            if data.get("message"):
                return str(data["message"])
    except json.JSONDecodeError:
        pass
    return (body_text or "").strip()[:240] or "Upstream Gemini error"


def _map_http_status(
    cap: str,
    model: str,
    status_code: int,
    body_text: str,
    headers: httpx.Headers,
    latency_ms: int,
) -> GeminiError:
    msg = _extract_error_message(body_text)
    lower = msg.lower()
    if status_code in (401, 403):
        err = GeminiError("gemini_auth_error", f"Gemini authentication failed ({status_code}): {msg}", status=status_code)
        health_registry.record_error(cap, model, err.code, err.message, latency_ms=latency_ms, reachable=False)
        return err
    if status_code == 429:
        ra = _parse_retry_after(headers)
        err = GeminiError("gemini_rate_limited", f"Gemini rate limit exceeded: {msg}", status=429, retry_after=ra)
        health_registry.record_error(cap, model, err.code, err.message, latency_ms=latency_ms, reachable=True)
        return err
    if status_code == 404 or (status_code == 400 and ("model" in lower or "not found" in lower or "unsupported" in lower)):
        err = GeminiError("gemini_invalid_model", f"Invalid or unsupported Gemini model '{model}': {msg}", status=status_code)
        health_registry.record_error(cap, model, err.code, err.message, latency_ms=latency_ms, reachable=True)
        return err
    err = GeminiError("gemini_upstream_error", f"Gemini returned HTTP {status_code}: {msg}", status=502)
    health_registry.record_error(cap, model, err.code, err.message, latency_ms=latency_ms, reachable=status_code < 500)
    return err


def extract_text_from_steps(steps: list[dict[str, Any]]) -> str:
    parts: list[str] = []
    for st in steps or []:
        if st.get("type") != "model_output":
            continue
        content = st.get("content")
        if isinstance(content, str):
            parts.append(content)
        elif isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "text" and block.get("text"):
                    parts.append(str(block["text"]))
    return "".join(parts).strip()


def extract_function_calls_from_steps(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for st in steps or []:
        if st.get("type") == "function_call":
            args = st.get("arguments")
            if isinstance(args, str):
                try:
                    args = json.loads(args) if args.strip() else {}
                except json.JSONDecodeError as e:
                    raise GeminiError("gemini_malformed_output", f"Malformed tool call JSON arguments: {e}", status=502) from e
            elif not isinstance(args, dict):
                args = {}
            out.append({
                "id": str(st.get("id") or f"call_{len(out) + 1}"),
                "name": str(st.get("name") or ""),
                "arguments": args,
            })
    return out


class GeminiClient:
    """Shared async client for Gemini /v1/interactions & /v1beta/interactions."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None):
        self._transport = transport

    def _headers(self) -> dict[str, str]:
        return {
            "x-goog-api-key": cfg.GEMINI_API_KEY,
            "Content-Type": "application/json",
            "Api-Revision": cfg.GEMINI_API_REVISION,
        }

    def _require_key(self, cap: str, model: str) -> None:
        if not cfg.GEMINI_API_KEY:
            err = GeminiError(
                "gemini_not_configured",
                "GEMINI_API_KEY is not configured in server environment.",
                status=503,
            )
            health_registry.record_error(cap, model, err.code, err.message, reachable=False)
            raise err

    def _client(self, timeout_s: float) -> httpx.AsyncClient:
        kwargs: dict[str, Any] = {"timeout": timeout_s}
        if self._transport is not None:
            kwargs["transport"] = self._transport
        return httpx.AsyncClient(**kwargs)

    async def create_interaction(
        self,
        *,
        model: str,
        input_turns: Any,
        system_instruction: str | None = None,
        tools: list[dict[str, Any]] | None = None,
        capability: str = "chat",
        api_version: str = "v1",
        response_format: dict[str, Any] | None = None,
        generation_config: dict[str, Any] | None = None,
        timeout_s: float | None = None,
    ) -> dict[str, Any]:
        self._require_key(capability, model)
        body: dict[str, Any] = {
            "model": model,
            "store": False,
            "input": input_turns,
        }
        if system_instruction:
            body["system_instruction"] = system_instruction
        if tools:
            body["tools"] = tools
        if response_format is not None:
            body["response_format"] = response_format
        if generation_config is not None:
            body["generation_config"] = generation_config
        elif response_format is None and "transcribe" not in model.lower() and "tts" not in model.lower():
            body["generation_config"] = {"thinking_level": _thinking_level_for(model)}

        url = f"{cfg.GEMINI_BASE_URL.rstrip('/')}/{api_version}/interactions"
        t0 = time.monotonic()
        try:
            async with self._client(timeout_s or cfg.GEMINI_TIMEOUT_S) as client:
                r = await client.post(url, headers=self._headers(), json=body)
        except httpx.TimeoutException as e:
            ms = int((time.monotonic() - t0) * 1000)
            err = GeminiError("gemini_timeout", f"Gemini request timed out after {ms}ms", status=504)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms, reachable=False)
            raise err from e
        except httpx.HTTPError as e:
            ms = int((time.monotonic() - t0) * 1000)
            err = GeminiError("gemini_upstream_error", f"Gemini connection error: {type(e).__name__}", status=502)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms, reachable=False)
            raise err from e

        ms = int((time.monotonic() - t0) * 1000)
        if r.status_code != 200:
            raise _map_http_status(capability, model, r.status_code, r.text, r.headers, ms)

        try:
            data = r.json()
        except json.JSONDecodeError as e:
            err = GeminiError("gemini_malformed_output", f"Gemini returned non-JSON payload: {e}", status=502)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms, reachable=True)
            raise err from e

        if not isinstance(data, dict) or not isinstance(data.get("steps"), list):
            err = GeminiError("gemini_malformed_output", "Gemini response missing 'steps' array.", status=502)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms, reachable=True)
            raise err

        health_registry.record_ok(capability, model, ms)
        return {
            "steps": data["steps"],
            "usage": data.get("usage") or {},
            "status": data.get("status") or "completed",
            "latency_ms": ms,
        }

    async def stream_interaction(
        self,
        *,
        model: str,
        input_turns: Any,
        system_instruction: str | None = None,
        tools: list[dict[str, Any]] | None = None,
        capability: str = "chat",
        timeout_s: float | None = None,
    ) -> AsyncIterator[dict[str, Any]]:
        self._require_key(capability, model)
        body: dict[str, Any] = {
            "model": model,
            "store": False,
            "stream": True,
            "input": input_turns,
            "generation_config": {"thinking_level": _thinking_level_for(model)},
        }
        if system_instruction:
            body["system_instruction"] = system_instruction
        if tools:
            body["tools"] = tools

        url = f"{cfg.GEMINI_BASE_URL.rstrip('/')}/v1/interactions"
        t0 = time.monotonic()
        steps_by_idx: dict[int, dict[str, Any]] = {}
        arg_buffers: dict[int, list[str]] = {}
        text_buffers: dict[int, list[str]] = {}
        usage: dict[str, Any] = {}
        saw_frame = False

        try:
            async with self._client(timeout_s or cfg.GEMINI_TIMEOUT_S) as client:
                async with client.stream("POST", url, headers=self._headers(), json=body) as r:
                    if r.status_code != 200:
                        raw = (await r.aread()).decode("utf-8", "replace")
                        ms = int((time.monotonic() - t0) * 1000)
                        raise _map_http_status(capability, model, r.status_code, raw, r.headers, ms)

                    async for line in r.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        payload = line[5:].strip()
                        if not payload or payload == "[DONE]":
                            continue
                        saw_frame = True
                        try:
                            ev = json.loads(payload)
                        except json.JSONDecodeError as e:
                            ms = int((time.monotonic() - t0) * 1000)
                            err = GeminiError("gemini_malformed_output", f"Malformed Gemini stream JSON: {e}", status=502)
                            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms)
                            raise err from e

                        ev_type = ev.get("event_type")
                        if ev_type == "error":
                            err_obj = ev.get("error") or {}
                            msg = str(err_obj.get("message") or "Gemini streaming error")
                            code_raw = str(err_obj.get("code") or "gemini_upstream_error")
                            mapped = "gemini_timeout" if "timeout" in code_raw else "gemini_upstream_error"
                            ms = int((time.monotonic() - t0) * 1000)
                            err = GeminiError(mapped, msg, status=504 if mapped == "gemini_timeout" else 502)
                            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms)
                            raise err

                        if ev_type == "step.start":
                            idx = int(ev.get("index", len(steps_by_idx)))
                            step = dict(ev.get("step") or {})
                            steps_by_idx[idx] = step
                            arg_buffers[idx] = []
                            text_buffers[idx] = []
                        elif ev_type == "step.delta":
                            idx = int(ev.get("index", 0))
                            delta = ev.get("delta") or {}
                            dtype = delta.get("type")
                            step = steps_by_idx.setdefault(idx, {"type": "model_output"})
                            if dtype == "text":
                                chunk = str(delta.get("text") or "")
                                if chunk:
                                    text_buffers.setdefault(idx, []).append(chunk)
                                    yield {"type": "text_delta", "delta": chunk}
                            elif dtype == "arguments_delta":
                                frag = delta.get("arguments")
                                if isinstance(frag, str):
                                    arg_buffers.setdefault(idx, []).append(frag)
                                elif isinstance(frag, dict):
                                    step["arguments"] = {**(step.get("arguments") or {}), **frag}
                            elif dtype == "thought_signature":
                                if delta.get("signature"):
                                    step["signature"] = delta["signature"]
                            elif dtype == "thought_summary":
                                if delta.get("content") is not None:
                                    step.setdefault("summary", []).append(delta["content"])
                        elif ev_type == "step.stop":
                            idx = int(ev.get("index", 0))
                            step = steps_by_idx.get(idx)
                            if step is not None:
                                if step.get("type") == "model_output":
                                    full_txt = "".join(text_buffers.get(idx, []))
                                    if full_txt and not step.get("content"):
                                        step["content"] = [{"type": "text", "text": full_txt}]
                                elif step.get("type") == "function_call":
                                    raw_args = "".join(arg_buffers.get(idx, []))
                                    if raw_args.strip():
                                        try:
                                            parsed_args = json.loads(raw_args)
                                        except json.JSONDecodeError as e:
                                            ms = int((time.monotonic() - t0) * 1000)
                                            err = GeminiError("gemini_malformed_output", f"Malformed streamed tool arguments: {e}", status=502)
                                            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms)
                                            raise err from e
                                        step["arguments"] = parsed_args if isinstance(parsed_args, dict) else {}
                            if isinstance(ev.get("usage"), dict):
                                usage = ev["usage"]
                        elif ev_type == "interaction.completed":
                            inter = ev.get("interaction") or {}
                            if isinstance(inter.get("usage"), dict):
                                usage = inter["usage"]
        except httpx.TimeoutException as e:
            ms = int((time.monotonic() - t0) * 1000)
            err = GeminiError("gemini_timeout", f"Gemini stream timed out after {ms}ms", status=504)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms, reachable=False)
            raise err from e
        except httpx.HTTPError as e:
            ms = int((time.monotonic() - t0) * 1000)
            err = GeminiError("gemini_upstream_error", f"Gemini stream failed: {type(e).__name__}", status=502)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms, reachable=False)
            raise err from e

        ms = int((time.monotonic() - t0) * 1000)
        if not saw_frame or not steps_by_idx:
            err = GeminiError("gemini_malformed_output", "Gemini stream ended without valid output steps.", status=502)
            health_registry.record_error(capability, model, err.code, err.message, latency_ms=ms)
            raise err

        ordered_steps = [steps_by_idx[i] for i in sorted(steps_by_idx.keys())]
        for idx, st in enumerate(ordered_steps):
            if st.get("type") == "model_output" and not st.get("content") and text_buffers.get(idx):
                st["content"] = [{"type": "text", "text": "".join(text_buffers[idx])}]

        health_registry.record_ok(capability, model, ms)
        yield {"type": "done", "steps": ordered_steps, "usage": usage, "latency_ms": ms}

    async def analyze_image(
        self,
        *,
        prompt_text: str,
        image_b64: str,
        mime_type: str = "image/jpeg",
        system_instruction: str | None = None,
        model: str | None = None,
    ) -> dict[str, Any]:
        target_model = model or cfg.GEMINI_VISION_MODEL
        clean_b64 = image_b64.split(",", 1)[1] if "," in image_b64 else image_b64
        input_turns = [{
            "type": "user_input",
            "content": [
                {"type": "text", "text": prompt_text},
                {"type": "image", "data": clean_b64, "mime_type": mime_type or "image/jpeg"},
            ],
        }]
        res = await self.create_interaction(
            model=target_model,
            input_turns=input_turns,
            system_instruction=system_instruction,
            capability="vision",
            api_version="v1",
        )
        txt = extract_text_from_steps(res["steps"])
        if not txt:
            err = GeminiError("gemini_malformed_output", "Gemini Vision returned empty text output.", status=502)
            health_registry.record_error("vision", target_model, err.code, err.message, latency_ms=res["latency_ms"])
            raise err
        return {**res, "text": txt, "model": target_model}

    async def transcribe_audio(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str = "audio/webm",
        lang: str = "",
        model: str | None = None,
    ) -> dict[str, Any]:
        target_model = model or cfg.GEMINI_STT_MODEL
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        norm_lang = (lang or "").strip().lower()[:2]
        codes = _STT_LANG_CODES.get(norm_lang, [])
        gen_cfg: dict[str, Any] = {"transcription_config": {"language_codes": codes}} if codes else {"transcription_config": {}}
        input_turns = [{
            "type": "user_input",
            "content": [{"type": "audio", "data": b64, "mime_type": mime_type or "audio/webm"}],
        }]
        res = await self.create_interaction(
            model=target_model,
            input_turns=input_turns,
            capability="stt",
            api_version="v1beta",
            generation_config=gen_cfg,
            timeout_s=35.0,
        )
        txt = extract_text_from_steps(res["steps"])
        return {
            "text": txt,
            "model": target_model,
            "latency_ms": res["latency_ms"],
            "usage": res["usage"],
        }

    async def synthesize_speech(
        self,
        *,
        text: str,
        lang: str = "en",
        voice: str | None = None,
        style: str | None = None,
        model: str | None = None,
    ) -> dict[str, Any]:
        target_model = model or cfg.GEMINI_TTS_MODEL
        norm_lang = (lang or "en").strip().lower()[:2]
        chosen_voice = voice or _TTS_VOICE_MAP.get(norm_lang, cfg.GEMINI_TTS_VOICE or "Kore")
        chosen_style = style or _TTS_STYLE_MAP.get(norm_lang, _TTS_STYLE_MAP["en"])
        input_turns = [{
            "type": "user_input",
            "content": [{
                "type": "text",
                "text": text,
                "annotations": [{"type": "speech_metadata", "style": chosen_style}],
            }],
        }]
        res = await self.create_interaction(
            model=target_model,
            input_turns=input_turns,
            capability="tts",
            api_version="v1beta",
            response_format={"type": "audio"},
            generation_config={"speech_config": [{"voice": chosen_voice}]},
            timeout_s=35.0,
        )
        for st in res["steps"]:
            if st.get("type") != "model_output":
                continue
            for block in st.get("content") or []:
                if isinstance(block, dict) and block.get("type") == "audio" and block.get("data"):
                    try:
                        audio_bytes = base64.b64decode(block["data"])
                    except Exception as e:
                        err = GeminiError("gemini_malformed_output", f"Invalid base64 audio from Gemini TTS: {e}", status=502)
                        health_registry.record_error("tts", target_model, err.code, err.message, latency_ms=res["latency_ms"])
                        raise err from e
                    if not audio_bytes:
                        break
                    return {
                        "audio": audio_bytes,
                        "mime_type": str(block.get("mime_type") or "audio/wav"),
                        "voice": chosen_voice,
                        "model": target_model,
                        "latency_ms": res["latency_ms"],
                        "usage": res["usage"],
                    }

        err = GeminiError("gemini_malformed_output", "Gemini TTS response contained no audio bytes.", status=502)
        health_registry.record_error("tts", target_model, err.code, err.message, latency_ms=res["latency_ms"])
        raise err

    async def probe_capabilities(self, probe_live: bool = True) -> dict[str, dict[str, Any]]:
        if probe_live and cfg.LLM_PROVIDER.strip().lower() != "mock":
            try:
                await self.create_interaction(
                    model=cfg.GEMINI_CHAT_MODEL,
                    input_turns=[{"type": "user_input", "content": [{"type": "text", "text": "Respond with OK."}]}],
                    capability="chat",
                    api_version="v1",
                    timeout_s=15.0,
                )
            except GeminiError:
                pass
        return health_registry.snapshot()
