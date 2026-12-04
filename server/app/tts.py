"""TTS provider interface: Edge Neural + Fish Audio/Muxlisa + Gemini neural speech + Mock test double + WAV/MP3 disk cache."""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import re
import time

import httpx

from .config import cfg
from .gemini import GeminiClient, GeminiError, health_registry


class TTSError(Exception):
    def __init__(self, code: str, message: str, retry_after: float | None = None, status: int = 502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.retry_after = retry_after
        self.status = status


@dataclass
class TTSResult:
    audio: bytes
    mime: str
    characters: int
    provider: str
    voice: str
    model: str = ""
    latency_ms: int = 0


class TTSProvider:
    name: str
    voice: str
    model: str

    def settings_key(self) -> str:
        return ""

    async def synthesize(self, text: str) -> TTSResult:
        raise NotImplementedError


def clean_for_speech(text: str) -> str:
    t = re.sub(r"```[\s\S]*?```", "", text)
    t = re.sub(r"`([^`]+)`", r"\1", t)
    t = re.sub(r"\*\*([^*]+)\*\*", r"\1", t)
    t = re.sub(r"\*([^*]+)\*", r"\1", t)
    t = re.sub(r"^#{1,6}\s+", "", t, flags=re.M)
    t = re.sub(r"https?://\S+", "", t)
    return re.sub(r"\s+", " ", t).strip()


_GEMINI_TTS_COOLDOWN_UNTIL: float = 0.0


class GeminiTTSProvider(TTSProvider):
    """Neural multilingual TTS via Google Gemini Interactions API (consistent female Kore voice)."""

    name = "gemini"

    def __init__(self, lang: str = "en", voice: str | None = None, model: str | None = None):
        self.lang = (lang or "en").strip().lower()[:2]
        self.voice = voice or cfg.GEMINI_TTS_VOICE or "Kore"
        self.model = model or cfg.GEMINI_TTS_MODEL
        self.client = GeminiClient()

    def settings_key(self) -> str:
        return f"lang={self.lang},voice={self.voice}"

    async def synthesize(self, text: str) -> TTSResult:
        global _GEMINI_TTS_COOLDOWN_UNTIL
        if not text:
            return TTSResult(b"", "audio/wav", 0, self.name, self.voice, self.model, 0)
        if self.client._transport is None and time.time() < _GEMINI_TTS_COOLDOWN_UNTIL:
            raise TTSError("gemini_rate_limited", "Gemini TTS quota cooldown active.", status=429)
        try:
            res = await self.client.synthesize_speech(
                text=text,
                lang=self.lang,
                voice=self.voice,
                model=self.model,
            )
        except GeminiError as e:
            if self.client._transport is None and e.status == 429:
                _GEMINI_TTS_COOLDOWN_UNTIL = time.time() + max(120.0, float(e.retry_after or 180.0))
            raise TTSError(e.code, e.message, retry_after=e.retry_after, status=e.status) from e
        return TTSResult(
            audio=res["audio"],
            mime=res["mime_type"],
            characters=len(text),
            provider=self.name,
            voice=res["voice"],
            model=res["model"],
            latency_ms=res["latency_ms"],
        )


class EdgeTTSProvider(TTSProvider):
    """Unlimited free Microsoft Edge Neural TTS with soft female voices per language."""

    name = "edge"
    model = "microsoft-edge-neural"
    CHEERFUL_VOICE = "en-US-EmmaMultilingualNeural"

    def __init__(self, lang: str = "en", voice: str | None = None, provider_name: str = "edge"):
        self.name = provider_name
        self.lang = (lang or "en").strip().lower()[:2]
        if voice:
            self.voice = voice
        elif provider_name == "cheerful":
            self.voice = self.CHEERFUL_VOICE
        else:
            voice_map = {
                "uz": cfg.EDGE_TTS_VOICE_UZ or "uz-UZ-MadinaNeural",
                "ru": cfg.EDGE_TTS_VOICE_RU or "ru-RU-SvetlanaNeural",
                "en": cfg.EDGE_TTS_VOICE_EN or "en-US-AvaMultilingualNeural",
            }
            self.voice = voice_map.get(self.lang, voice_map["en"])

    def settings_key(self) -> str:
        return f"lang={self.lang},voice={self.voice}"

    async def synthesize(self, text: str) -> TTSResult:
        if not text:
            return TTSResult(b"", "audio/mpeg", 0, self.name, self.voice, self.model, 0)
        import asyncio
        import edge_tts

        t0 = time.perf_counter()
        last_err: Exception | None = None
        audio = b""
        for attempt in range(2):
            try:
                comm = edge_tts.Communicate(text, self.voice)
                chunks: list[bytes] = []
                async for msg in comm.stream():
                    if msg.get("type") == "audio" and msg.get("data"):
                        chunks.append(msg["data"])
                audio = b"".join(chunks)
                if len(audio) >= 64:
                    break
                last_err = RuntimeError("Edge Neural TTS returned empty audio.")
            except Exception as e:
                last_err = e
            if attempt == 0:
                await asyncio.sleep(0.35)
        if len(audio) < 64:
            if last_err is not None:
                raise TTSError("edge_tts_failed", f"Edge Neural TTS error: {last_err}", status=502) from last_err
            raise TTSError("edge_tts_empty", "Edge Neural TTS returned empty audio.", status=502)
        latency_ms = int((time.perf_counter() - t0) * 1000)
        health_registry.record_ok("tts", self.model, latency_ms)
        return TTSResult(
            audio=audio,
            mime="audio/mpeg",
            characters=len(text),
            provider=self.name,
            voice=self.voice,
            model=self.model,
            latency_ms=latency_ms,
        )


_MUXLISA_LAST_STATUS = "ready" if cfg.MUXLISA_API_KEY else "unconfigured"
_MUXLISA_COOLDOWN_UNTIL = 0.0


class FishMuxlisaTTSProvider(TTSProvider):
    """Single-timbre Fish Audio neural TTS (`s2.1-pro-free`) with optional Muxlisa AI Uzbek primary routing."""

    name = "fish"

    def __init__(self, lang: str = "en", voice: str | None = None, model: str | None = None):
        self.lang = (lang or "en").strip().lower()[:2]
        self.voice = voice or cfg.FISH_AUDIO_VOICE_ID or "2a1036d645634680b3cc69aeeb60375b"
        self.model = model or cfg.FISH_AUDIO_MODEL or "s2.1-pro-free"

    def settings_key(self) -> str:
        use_mux = "1" if (self.lang == "uz" and cfg.MUXLISA_API_KEY and _MUXLISA_LAST_STATUS != "insufficient_balance") else "0"
        return f"lang={self.lang},voice={self.voice},mux={use_mux}"

    async def _try_muxlisa(self, client: httpx.AsyncClient, text: str, t0: float) -> TTSResult | None:
        global _MUXLISA_LAST_STATUS, _MUXLISA_COOLDOWN_UNTIL
        if self.lang != "uz" or not cfg.MUXLISA_API_KEY:
            return None
        if _MUXLISA_LAST_STATUS == "insufficient_balance" and time.time() < _MUXLISA_COOLDOWN_UNTIL:
            return None
        try:
            resp = await client.post(
                "https://service.muxlisa.uz/api/v2/tts",
                headers={"x-api-key": cfg.MUXLISA_API_KEY, "Content-Type": "application/json"},
                json={"text": text, "speaker": int(cfg.MUXLISA_SPEAKER)},
                timeout=4.0,
            )
            if resp.status_code == 200 and len(resp.content) > 256:
                _MUXLISA_LAST_STATUS = "ok"
                data = resp.content
                ctype = (resp.headers.get("content-type") or "").lower()
                mime = "audio/wav" if ("wav" in ctype or data[:4] == b"RIFF") else "audio/mpeg"
                latency_ms = int((time.perf_counter() - t0) * 1000)
                health_registry.record_ok("tts", "muxlisa-v2", latency_ms)
                return TTSResult(
                    audio=data,
                    mime=mime,
                    characters=len(text),
                    provider=self.name,
                    voice=f"muxlisa-speaker-{cfg.MUXLISA_SPEAKER}",
                    model="muxlisa-v2",
                    latency_ms=latency_ms,
                )
            if resp.status_code == 402:
                _MUXLISA_LAST_STATUS = "insufficient_balance"
                _MUXLISA_COOLDOWN_UNTIL = time.time() + 600.0
        except httpx.TimeoutException:
            _MUXLISA_LAST_STATUS = "timeout"
            _MUXLISA_COOLDOWN_UNTIL = time.time() + 600.0
        except Exception:
            pass
        return None

    async def synthesize(self, text: str) -> TTSResult:
        if not text:
            return TTSResult(b"", "audio/mpeg", 0, self.name, self.voice, self.model, 0)
        t0 = time.perf_counter()
        async with httpx.AsyncClient(timeout=cfg.TTS_TIMEOUT_S) as client:
            mux_res = await self._try_muxlisa(client, text, t0)
            if mux_res is not None:
                return mux_res

            if not cfg.FISH_AUDIO_API_KEY:
                raise TTSError("tts_not_configured", "FISH_AUDIO_API_KEY is not configured.", status=503)

            try:
                resp = await client.post(
                    "https://api.fish.audio/v1/tts",
                    headers={
                        "Authorization": f"Bearer {cfg.FISH_AUDIO_API_KEY}",
                        "Content-Type": "application/json",
                        "model": self.model,
                    },
                    json={"text": text, "reference_id": self.voice, "format": "mp3"},
                )
            except Exception as e:
                raise TTSError("fish_tts_network", f"Fish Audio request failed: {e}", status=502) from e

        if resp.status_code != 200 or len(resp.content) < 256:
            retry_after = None
            if resp.status_code == 429:
                retry_after = float(resp.headers.get("retry-after", "5") or "5")
            status = 429 if resp.status_code == 429 else 502
            raise TTSError("fish_tts_failed", f"Fish Audio HTTP {resp.status_code}", retry_after=retry_after, status=status)

        latency_ms = int((time.perf_counter() - t0) * 1000)
        health_registry.record_ok("tts", self.model, latency_ms)
        return TTSResult(
            audio=resp.content,
            mime="audio/mpeg",
            characters=len(text),
            provider=self.name,
            voice=self.voice,
            model=self.model,
            latency_ms=latency_ms,
        )


class MockTTSProvider(TTSProvider):
    """Explicit opt-in test double (`TTS_PROVIDER=mock`). Never used in production mode."""

    name = "mock"
    voice = "mock-voice"
    model = "mock-tts"

    def __init__(self, lang: str = "en"):
        self.lang = lang

    def settings_key(self) -> str:
        return f"lang={self.lang}"

    async def synthesize(self, text: str) -> TTSResult:
        health_registry.record_ok("tts", self.model, 1)
        # Minimal valid WAV header + 0-sample PCM payload
        wav = b"RIFF$\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80>\x00\x00\x00}\x00\x00\x02\x00\x10\x00data\x00\x00\x00\x00"
        return TTSResult(wav, "audio/wav", len(text), self.name, self.voice, self.model, 1)


def default_provider_for_lang(lang: str | None = None) -> str:
    """Per-language default voice routing: UZ -> Kore (gemini), RU -> Emma (cheerful), EN -> Ava (edge)."""
    lc = (lang or "en").strip().lower()[:2]
    if lc == "uz":
        return "gemini"
    if lc == "ru":
        return "cheerful"
    return "edge"


def build_provider(name: str | None = None, lang: str | None = None) -> TTSProvider:
    lc = (lang or "en").strip().lower()[:2]
    if name is None and (cfg.TTS_PROVIDER or "").strip().lower() == "mock":
        return MockTTSProvider(lang=lc)
    raw = (name or "").strip().lower()
    if not raw or raw == "auto":
        prov = default_provider_for_lang(lc)
    else:
        prov = raw
    if prov == "mock":
        return MockTTSProvider(lang=lc)
    if prov in ("cheerful", "emma"):
        return EdgeTTSProvider(lang=lc, provider_name="cheerful")
    if prov in ("fish", "muxlisa", "fish_muxlisa"):
        return FishMuxlisaTTSProvider(lang=lc)
    if prov == "gemini":
        return GeminiTTSProvider(lang=lc)
    return EdgeTTSProvider(lang=lc)


def list_tts_engines() -> list[dict]:
    return [
        {
            "id": "edge",
            "label": "Microsoft Edge Neural",
            "model": "microsoft-edge-neural",
            "configured": True,
            "default": False,
            "default_langs": ["en"],
            "voices": {
                "uz": cfg.EDGE_TTS_VOICE_UZ or "uz-UZ-MadinaNeural",
                "ru": cfg.EDGE_TTS_VOICE_RU or "ru-RU-SvetlanaNeural",
                "en": cfg.EDGE_TTS_VOICE_EN or "en-US-AvaMultilingualNeural",
            },
        },
        {
            "id": "cheerful",
            "label": "Emma Cheerful Multilingual",
            "model": "microsoft-edge-neural",
            "configured": True,
            "default": False,
            "default_langs": ["ru"],
            "voices": {
                "uz": EdgeTTSProvider.CHEERFUL_VOICE,
                "ru": EdgeTTSProvider.CHEERFUL_VOICE,
                "en": EdgeTTSProvider.CHEERFUL_VOICE,
            },
        },
        {
            "id": "gemini",
            "label": "AgroPulse Gemini Neural",
            "model": cfg.GEMINI_TTS_MODEL,
            "configured": bool(cfg.GEMINI_API_KEY),
            "default": True,
            "default_langs": ["uz"],
            "voices": {
                "uz": cfg.GEMINI_TTS_VOICE or "Kore",
                "ru": cfg.GEMINI_TTS_VOICE or "Kore",
                "en": cfg.GEMINI_TTS_VOICE or "Kore",
            },
        },
    ]


class TTSCache:
    """Disk-backed TTS clip cache with LRU eviction bounded to `max_bytes`."""

    def __init__(self, directory: Path, max_bytes: int = 50 * 1024 * 1024):
        self.dir = directory
        self.max_bytes = max_bytes
        if self.dir.exists():
            self.prune()

    @staticmethod
    def key(provider: TTSProvider, text: str, scope_version: str) -> str:
        norm = re.sub(r"\s+", " ", text.strip().lower())
        raw = "|".join([provider.name, provider.voice, provider.model, provider.settings_key(), scope_version, norm])
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def _touch(self, path: Path) -> None:
        try:
            os.utime(path, None)
        except OSError:
            pass

    def prune(self) -> int:
        """Evict least-recently-used cached audio files until total size <= max_bytes."""
        if not self.dir.exists() or self.max_bytes <= 0:
            return 0
        entries: list[tuple[float, int, Path]] = []
        total = 0
        for p in self.dir.iterdir():
            if not p.is_file() or p.suffix not in (".wav", ".mp3"):
                continue
            try:
                st = p.stat()
                total += st.st_size
                entries.append((st.st_mtime, st.st_size, p))
            except OSError:
                continue
        if total <= self.max_bytes:
            return 0
        entries.sort(key=lambda item: item[0])
        removed = 0
        for _, size, p in entries:
            if total <= self.max_bytes:
                break
            try:
                p.unlink()
                total -= size
                removed += 1
            except OSError:
                continue
        return removed

    def get_with_mime(self, k: str) -> tuple[bytes, str] | None:
        wav_path = self.dir / f"{k}.wav"
        if wav_path.exists():
            self._touch(wav_path)
            return wav_path.read_bytes(), "audio/wav"
        mp3_path = self.dir / f"{k}.mp3"
        if mp3_path.exists():
            self._touch(mp3_path)
            data = mp3_path.read_bytes()
            mime = "audio/wav" if data[:4] == b"RIFF" else "audio/mpeg"
            return data, mime
        return None

    def get(self, k: str) -> bytes | None:
        found = self.get_with_mime(k)
        return found[0] if found else None

    def put(self, k: str, data: bytes, mime: str = "audio/wav"):
        self.dir.mkdir(parents=True, exist_ok=True)
        ext = ".wav" if ("wav" in mime.lower() or data[:4] == b"RIFF") else ".mp3"
        (self.dir / f"{k}{ext}").write_bytes(data)
        self.prune()
