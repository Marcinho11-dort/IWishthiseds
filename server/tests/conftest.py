"""Shared test configuration isolating storage paths per test."""
from __future__ import annotations

import pytest
from app import config, main
from app.pasture import init_store


@pytest.fixture(autouse=True)
def _reset_state(tmp_path, monkeypatch):
    monkeypatch.setattr(config.cfg, "STORAGE", tmp_path)
    monkeypatch.setattr(main, "tts_cache", main.TTSCache(tmp_path / "tts_cache"))
    init_store()
