"""Live smoke test verifying all Gemini API capabilities with the configured server key.

Outputs structured telemetry (never secrets) to the scratch directory JSON path.
"""
from __future__ import annotations

import asyncio
import base64
import json
from pathlib import Path
import sys
import time

SERVER_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = SERVER_ROOT.parent
if str(SERVER_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVER_ROOT))

from app import innovation  # noqa: E402
from app.config import cfg  # noqa: E402
from app.gemini import GeminiClient, GeminiError  # noqa: E402
from app.llm import GeminiLLM  # noqa: E402
from app.pasture import init_store  # noqa: E402
from app.tts import GeminiTTSProvider  # noqa: E402

OUT_PATH = Path(
    r"C:\Users\User\.gemini\antigravity\brain\239fdfa9-5275-4f59-a139-b0f566c2ec62\scratch\live_gemini_smoke.json"
)


async def run_smoke() -> dict:
    init_store()
    report: dict = {
        "measured_at_epoch_s": round(time.time(), 2),
        "key_configured": bool(cfg.GEMINI_API_KEY),
        "models": {
            "chat": cfg.GEMINI_CHAT_MODEL,
            "vision": cfg.GEMINI_VISION_MODEL,
            "stt": cfg.GEMINI_STT_MODEL,
            "tts": cfg.GEMINI_TTS_MODEL,
            "tts_voice": cfg.GEMINI_TTS_VOICE,
        },
        "checks": {},
    }
    if not cfg.GEMINI_API_KEY:
        report["ok"] = False
        report["error"] = "GEMINI_API_KEY is not configured in server/.env"
        return report

    llm = GeminiLLM()
    tools = [
        {
            "type": "function",
            "function": {
                "name": "focusPasture",
                "description": "Select a pasture zone by id on the map.",
                "parameters": {
                    "type": "object",
                    "properties": {"pasture": {"type": "string"}},
                    "required": ["pasture"],
                },
            },
        }
    ]

    # 1. Plain Chat
    t0 = time.monotonic()
    plain = await llm.complete(
        [{"role": "user", "content": "Say OK in 3 words about Uzbekistan mountain pastures."}],
        [],
    )
    report["checks"]["chat_plain"] = {
        "ok": bool(plain.content.strip()),
        "latency_ms": round((time.monotonic() - t0) * 1000),
        "tokens": plain.tokens,
        "preview": plain.content[:140],
    }

    # 2. Streaming Chat
    t0 = time.monotonic()
    deltas: list[str] = []
    final_stream = None
    async for ev in llm.stream_complete(
        [{"role": "user", "content": "Write two short sentences on rotational grazing rest."}],
        [],
    ):
        if ev["type"] == "text_delta":
            deltas.append(ev["delta"])
        elif ev["type"] == "final":
            final_stream = ev["response"]
    report["checks"]["chat_stream"] = {
        "ok": bool(final_stream and final_stream.content.strip()),
        "latency_ms": round((time.monotonic() - t0) * 1000),
        "delta_chunks": len(deltas),
        "tokens": getattr(final_stream, "tokens", 0),
        "preview": (final_stream.content[:140] if final_stream else ""),
    }

    # 3. Function Calling
    t0 = time.monotonic()
    fc_resp = await llm.complete(
        [{"role": "user", "content": "Focus on zaamin_alpine pasture using the tool."}],
        tools,
    )
    report["checks"]["chat_function_call"] = {
        "ok": len(fc_resp.tool_calls) >= 1,
        "latency_ms": round((time.monotonic() - t0) * 1000),
        "calls": [{"name": c.name, "args": c.args} for c in fc_resp.tool_calls],
        "raw_step_types": [s.get("type") for s in fc_resp.raw_steps],
    }

    # 4. Vision on sample photo
    sample_photo = PROJECT_ROOT / "app" / "public" / "samples" / "zaamin_meadow.jpg"
    img_b64 = base64.b64encode(sample_photo.read_bytes()).decode("ascii")
    t0 = time.monotonic()
    vis = await innovation.analyze_vision_photo(
        image_b64=img_b64,
        mime_type="image/jpeg",
        pasture_id="zaamin_alpine",
        cv_metrics={
            "exg_mean": 0.24,
            "vari_mean": 0.16,
            "gli_mean": 0.19,
            "green_cover_pct": 66,
            "dry_litter_pct": 16,
            "bare_soil_pct": 16,
            "salinity_crust_pct": 2,
        },
    )
    report["checks"]["vision"] = {
        "ok": bool(vis.get("ok") and vis.get("diagnosis", {}).get("grazing_verdict")),
        "latency_ms": round((time.monotonic() - t0) * 1000),
        "verdict": vis.get("diagnosis", {}).get("grazing_verdict"),
        "cover_grade": vis.get("diagnosis", {}).get("cover_grade"),
        "model_used": vis.get("model_used"),
    }

    # 5. TTS across EN / RU / UZ
    tts_samples = {
        "en": "Zaamin Alpine meadow has 24 sustainable grazing days.",
        "ru": "На пастбище Заамин корма хватит на двадцать четыре дня.",
        "uz": "Zomin yaylovida yigirma to‘rt kunlik yem zaxirasi bor.",
    }
    tts_results: dict = {}
    en_wav_bytes = b""
    for lang, phrase in tts_samples.items():
        t0 = time.monotonic()
        prov = GeminiTTSProvider(lang=lang)
        res = await prov.synthesize(phrase)
        is_riff = res.audio[:4] == b"RIFF"
        tts_results[lang] = {
            "ok": len(res.audio) > 512 and is_riff,
            "latency_ms": round((time.monotonic() - t0) * 1000),
            "bytes": len(res.audio),
            "mime": res.mime,
            "voice": res.voice,
            "riff_header": is_riff,
        }
        if lang == "en":
            en_wav_bytes = res.audio
    report["checks"]["tts"] = tts_results

    # 6. STT on generated WAV audio
    t0 = time.monotonic()
    stt_res = await GeminiClient().transcribe_audio(
        audio_bytes=en_wav_bytes,
        mime_type="audio/wav",
        lang="en",
    )
    report["checks"]["stt"] = {
        "ok": bool(str(stt_res.get("text") or "").strip()),
        "latency_ms": round((time.monotonic() - t0) * 1000),
        "transcript": stt_res.get("text"),
        "model": stt_res.get("model"),
    }

    all_ok = (
        report["checks"]["chat_plain"]["ok"]
        and report["checks"]["chat_stream"]["ok"]
        and report["checks"]["chat_function_call"]["ok"]
        and report["checks"]["vision"]["ok"]
        and all(v["ok"] for v in tts_results.values())
        and report["checks"]["stt"]["ok"]
    )
    report["ok"] = all_ok
    return report


def main() -> int:
    try:
        rep = asyncio.run(run_smoke())
    except GeminiError as e:
        rep = {"ok": False, "error_code": e.code, "error": e.message}
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(rep, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(rep, indent=2, ensure_ascii=False))
    return 0 if rep.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
