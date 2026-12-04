"""Usage and latency accounting (in-memory + jsonl). Separates mock test-double vs live provider metrics."""
from __future__ import annotations

import json
import threading
import time

from .config import cfg


class Usage:
    def __init__(self):
        self.lock = threading.Lock()
        self.llm = {"requests": 0, "prompt_tokens": 0, "completion_tokens": 0, "reasoning_tokens": 0, "retries": 0, "rate_limited": 0, "errors": 0}
        self.llm_live = {"requests": 0, "questions": 0, "prompt_tokens": 0, "completion_tokens": 0, "reasoning_tokens": 0, "rate_limited": 0, "errors": 0}
        self.llm_mock = {"requests": 0, "questions": 0, "prompt_tokens": 0, "completion_tokens": 0, "errors": 0}
        self.tts = {"requests": 0, "cache_hits": 0, "characters": 0, "characters_estimated": 0, "errors": 0}
        self.stt = {"requests": 0, "errors": 0, "seconds_estimated": 0.0}
        self.questions = {"count": 0, "live_count": 0, "mock_count": 0, "cancelled": 0, "actions_ok": 0, "actions_failed": 0, "errors": 0}
        self.first_text_ms: list[float] = []
        self.first_audio_ms: list[float] = []
        self.question_tokens: list[int] = []
        self.live_question_tokens: list[int] = []
        self.rate_limit_info: dict = {}

    def _log(self, kind: str, data: dict):
        try:
            cfg.STORAGE.mkdir(exist_ok=True)
            with open(cfg.STORAGE / "usage.jsonl", "a", encoding="utf-8") as f:
                f.write(json.dumps({"t": time.time(), "kind": kind, **data}) + "\n")
        except OSError:
            pass

    def add(self, section: str, **kw):
        with self.lock:
            d = getattr(self, section)
            for k, v in kw.items():
                d[k] = d.get(k, 0) + v
        self._log(section, kw)

    def add_llm(self, is_mock: bool, **kw):
        with self.lock:
            for k, v in kw.items():
                self.llm[k] = self.llm.get(k, 0) + v
            target = self.llm_mock if is_mock else self.llm_live
            for k, v in kw.items():
                if k in target:
                    target[k] = target.get(k, 0) + v
        self._log("llm_mock" if is_mock else "llm_live", kw)

    def record_question(self, is_mock: bool, tokens: int):
        with self.lock:
            self.questions["count"] += 1
            self.question_tokens.append(tokens)
            if is_mock:
                self.questions["mock_count"] += 1
                self.llm_mock["questions"] += 1
            else:
                self.questions["live_count"] += 1
                self.llm_live["questions"] += 1
                self.live_question_tokens.append(tokens)

    def sample(self, name: str, value: float):
        with self.lock:
            getattr(self, name).append(value)

    @staticmethod
    def _pct(xs: list[float], p: float):
        if not xs:
            return None
        s = sorted(xs)
        return round(s[min(len(s) - 1, int(round(p * (len(s) - 1))))], 0)

    def snapshot(self) -> dict:
        with self.lock:
            live_q = self.questions["live_count"]
            live_tok = self.llm_live["prompt_tokens"] + self.llm_live["completion_tokens"]
            live_per_q = round(live_tok / live_q) if live_q else None
            return {
                "llm": dict(self.llm),
                "llm_live": dict(self.llm_live),
                "llm_mock": dict(self.llm_mock),
                "tts": dict(self.tts),
                "stt": dict(self.stt),
                "questions": dict(self.questions),
                "latency_ms": {
                    "first_text_p50": self._pct(self.first_text_ms, 0.5), "first_text_p95": self._pct(self.first_text_ms, 0.95),
                    "first_audio_p50": self._pct(self.first_audio_ms, 0.5), "first_audio_p95": self._pct(self.first_audio_ms, 0.95),
                    "samples_text": len(self.first_text_ms), "samples_audio": len(self.first_audio_ms),
                    "p95_note": "Small-sample provisional statistic" if len(self.first_text_ms) < 20 else "Observed sample",
                },
                "tokens_per_question_avg": live_per_q,
                "budget_estimate": {
                    "status": "provisional_live_sample" if live_q else "no_live_llm_samples",
                    "live_samples": live_q,
                    "label": (
                        f"PROVISIONAL estimate from {live_q} live LLM question(s); mock tokens excluded. Provider account limits require console inspection."
                        if live_q else
                        "UNMEASURED (0 live Groq questions; mock test-double tokens are excluded from real forecasts)."
                    ),
                    "forecast_25_questions_tokens": live_per_q * 25 if live_per_q is not None else None,
                    "forecast_50_questions_tokens": live_per_q * 50 if live_per_q is not None else None,
                    "account_limit_source": None,
                },
                "tts_characters_note": "Edge TTS reports no usage; characters are locally counted (estimate). ElevenLabs uses the returned character-cost header when present.",
            }


usage = Usage()
