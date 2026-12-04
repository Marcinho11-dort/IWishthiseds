"""Server configuration from environment (.env in server/). Secrets stay here."""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")


def _f(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


class Config:
    # --- Unified Gemini AI ---
    LLM_PROVIDER = _f("LLM_PROVIDER", "auto")            # auto | gemini | mock (mock = explicit test double only)
    TTS_PROVIDER = _f("TTS_PROVIDER", "edge")            # edge | fish | gemini | mock (mock = explicit test double only)
    EDGE_TTS_VOICE_UZ = _f("EDGE_TTS_VOICE_UZ", "uz-UZ-MadinaNeural")
    EDGE_TTS_VOICE_RU = _f("EDGE_TTS_VOICE_RU", "ru-RU-SvetlanaNeural")
    EDGE_TTS_VOICE_EN = _f("EDGE_TTS_VOICE_EN", "en-US-AvaMultilingualNeural")
    FISH_AUDIO_API_KEY = _f("FISH_AUDIO_API_KEY")
    FISH_AUDIO_MODEL = _f("FISH_AUDIO_MODEL", "s2.1-pro-free")
    FISH_AUDIO_VOICE_ID = _f("FISH_AUDIO_VOICE_ID", "2a1036d645634680b3cc69aeeb60375b")
    MUXLISA_API_KEY = _f("MUXLISA_API_KEY")
    MUXLISA_SPEAKER = int(_f("MUXLISA_SPEAKER", "0") or "0")
    TTS_TIMEOUT_S = float(_f("TTS_TIMEOUT_S", "25"))
    GEMINI_API_KEY = _f("GEMINI_API_KEY")
    GEMINI_BASE_URL = _f("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com")
    GEMINI_API_REVISION = _f("GEMINI_API_REVISION", "2026-05-20")
    GEMINI_CHAT_MODEL = _f("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite")
    GEMINI_VISION_MODEL = _f("GEMINI_VISION_MODEL", "gemini-3.5-flash-lite")
    GEMINI_STT_MODEL = _f("GEMINI_STT_MODEL", "gemini-3.5-transcribe")
    GEMINI_TTS_MODEL = _f("GEMINI_TTS_MODEL", "gemini-3.8-flash-lite-tts")
    GEMINI_TTS_VOICE = _f("GEMINI_TTS_VOICE", "Kore")
    GEMINI_TIMEOUT_S = float(_f("GEMINI_TIMEOUT_S", "45"))
    LLM_MAX_ROUNDS = int(_f("LLM_MAX_ROUNDS", "6"))
    # --- Telegram Shepherd Alerts ---
    TELEGRAM_BOT_TOKEN = _f("TELEGRAM_BOT_TOKEN")
    TELEGRAM_BOT_USERNAME = _f("TELEGRAM_BOT_USERNAME", "chopon_alertbot")
    # --- Optional NASA FIRMS Live Wildfire Satellite Key ---
    NASA_FIRMS_MAP_KEY = _f("NASA_FIRMS_MAP_KEY")
    # --- Optional Copernicus Data Space (CDSE) Sentinel-2 10m Statistical API ---
    COPERNICUS_CLIENT_ID = _f("COPERNICUS_CLIENT_ID")
    COPERNICUS_CLIENT_SECRET = _f("COPERNICUS_CLIENT_SECRET")
    # --- Optional Free Pl@ntNet Botanical Vision API (500 req/day free at my.plantnet.org) ---
    PLANTNET_API_KEY = _f("PLANTNET_API_KEY")
    # --- Owner / server ---
    OWNER_TOKEN = _f("OWNER_TOKEN")                       # empty => owner endpoints loopback-only
    CORS_ORIGINS = list(dict.fromkeys(
        origin.strip()
        for origin in (
            _f("CORS_ORIGINS") or "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",") + ["https://marcinho11-dort.github.io"]
        if origin.strip()
    ))
    STORAGE = ROOT / "storage"


cfg = Config()
