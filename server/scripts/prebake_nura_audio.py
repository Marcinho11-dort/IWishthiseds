"""Pre-bake static NURA tour MP3 narration across (edge, fish) x (uz, ru, en) into app/public/audio/nura/."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
import re
import sys

SERVER_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))

from app.pasture import init_store, store  # noqa: E402
from app.tts import build_provider, clean_for_speech  # noqa: E402

TOUR_TSX = REPO_ROOT / "app" / "src" / "components" / "DemoTourOverlay.tsx"
OUT_ROOT = REPO_ROOT / "app" / "public" / "audio" / "nura"
ENGINES = ("edge", "fish")
LANGS = ("uz", "ru", "en")


def extract_tour_scripts(zones_count: int) -> dict[str, dict[str, str]]:
    """Parse canonical beat scripts + UI ending/farewell directly from DemoTourOverlay.tsx."""
    src = TOUR_TSX.read_text(encoding="utf-8")
    beats: dict[str, dict[str, str]] = {lang: {} for lang in LANGS}

    step_blocks = re.findall(
        r"\{\s*id:\s*'([^']+)',[\s\S]*?script:\s*\{([\s\S]*?)\},\s*(?:setup|afterMount|dwellMs|\})",
        src,
    )
    for beat_id, scr in step_blocks:
        for lang, raw in re.findall(r"\b(en|ru|uz):\s*'((?:\\'|[^'])*)'", scr):
            text = raw.replace("\\'", "'").replace("{zones}", str(zones_count))
            beats[lang][beat_id] = clean_for_speech(text)[:420]

    # Extract UI_COPY ending & farewell strings per language block
    for lang in LANGS:
        m_lang = re.search(rf"\b{lang}:\s*\{{([\s\S]*?)\n  \}},", src)
        if not m_lang:
            continue
        blk = m_lang.group(1)
        m_end = re.search(r"endTitle:\s*'((?:\\'|[^'])*)'", blk)
        m_bye = re.search(r"byeText:\s*'((?:\\'|[^'])*)'", blk)
        if m_end:
            beats[lang]["ending"] = clean_for_speech(m_end.group(1).replace("\\'", "'"))[:420]
        if m_bye:
            beats[lang]["farewell"] = clean_for_speech(m_bye.group(1).replace("\\'", "'"))[:420]

    return beats


async def synthesize_all() -> int:
    init_store()
    zones_count = len(store.active.pastures)
    scripts = extract_tour_scripts(zones_count)

    expected_beats = 9
    for lang in LANGS:
        if len(scripts[lang]) != expected_beats:
            print(f"ERROR: expected {expected_beats} beats for {lang}, got {list(scripts[lang].keys())}")
            return 1

    manifest: list[dict] = []
    sem = asyncio.Semaphore(3)
    failures: list[str] = []

    async def _run_one(engine: str, lang: str, beat_id: str, text: str) -> None:
        out_path = OUT_ROOT / engine / lang / f"{beat_id}.mp3"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        if out_path.exists() and out_path.stat().st_size > 2000 and "--force" not in sys.argv:
            manifest.append(
                {
                    "engine": engine,
                    "lang": lang,
                    "beat": beat_id,
                    "bytes": out_path.stat().st_size,
                    "provider": engine,
                    "model": "cached",
                    "voice": lang,
                }
            )
            print(f"SKIP {engine}/{lang}/{beat_id}.mp3 ({out_path.stat().st_size} B, existing)")
            return
        prov = build_provider(name=engine, lang=lang)
        last_exc: Exception | None = None
        async with sem:
            for attempt in range(3):
                try:
                    res = await asyncio.wait_for(prov.synthesize(text), timeout=35.0)
                    if len(res.audio) > 2000:
                        out_path.write_bytes(res.audio)
                        manifest.append(
                            {
                                "engine": engine,
                                "lang": lang,
                                "beat": beat_id,
                                "bytes": len(res.audio),
                                "provider": res.provider,
                                "model": res.model,
                                "voice": res.voice,
                            }
                        )
                        print(f"OK {engine}/{lang}/{beat_id}.mp3 ({len(res.audio)} B, {res.model})")
                        return
                    last_exc = RuntimeError(f"too small ({len(res.audio)} B)")
                except Exception as exc:
                    last_exc = exc
                await asyncio.sleep(0.5 * (attempt + 1))
        failures.append(f"{engine}/{lang}/{beat_id}: {last_exc}")

    tasks = [
        _run_one(engine, lang, beat_id, text)
        for engine in ENGINES
        for lang in LANGS
        for beat_id, text in scripts[lang].items()
    ]
    await asyncio.gather(*tasks)

    manifest.sort(key=lambda x: (x["engine"], x["lang"], x["beat"]))
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    (OUT_ROOT / "manifest.json").write_text(json.dumps({"clips": manifest}, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"\nGenerated {len(manifest)}/{len(tasks)} pre-baked clips; failures={len(failures)}")
    if failures:
        for f in failures:
            print("FAIL:", f)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(synthesize_all()))
