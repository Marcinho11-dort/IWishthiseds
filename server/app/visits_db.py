"""Lightweight SQLite store for persisted Field Notebook observations (Web + Telegram + Offline Sync)."""
from __future__ import annotations

import os
from pathlib import Path
import re
import sqlite3
import tempfile
import uuid
from datetime import datetime, timezone
from typing import Any

from .config import cfg

VALID_WATER_STATUS = {"unknown", "available", "dry"}
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_PHOTO_DATA_URL_RE = re.compile(r"^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$", re.IGNORECASE)


def db_path() -> Path:
    override = (os.environ.get("AGROPULSE_VISITS_DB") or "").strip()
    if override:
        return Path(override)
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return Path(tempfile.gettempdir()) / f"agropulse_test_visits_{os.getpid()}.db"
    return cfg.STORAGE / "agropulse.db"


def _connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS field_visits (
            id TEXT PRIMARY KEY,
            dataset_version TEXT NOT NULL,
            pasture_id TEXT NOT NULL,
            pasture_name TEXT NOT NULL,
            visit_date TEXT NOT NULL,
            grass_height_cm REAL,
            water_status TEXT NOT NULL DEFAULT 'unknown',
            note TEXT NOT NULL DEFAULT '',
            lat REAL,
            lon REAL,
            photo_b64 TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT 'web',
            author TEXT NOT NULL DEFAULT 'pastoralist',
            created_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_field_visits_pasture ON field_visits(dataset_version, pasture_id, visit_date DESC)"
    )
    conn.commit()
    return conn


def _row_to_dict(r: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": r["id"],
        "dataset_version": r["dataset_version"],
        "pasture_id": r["pasture_id"],
        "pasture_name": r["pasture_name"],
        "visit_date": r["visit_date"],
        "grass_height_cm": r["grass_height_cm"],
        "water_status": r["water_status"],
        "note": r["note"],
        "lat": r["lat"],
        "lon": r["lon"],
        "photo_b64": r["photo_b64"],
        "source": r["source"],
        "author": r["author"],
        "created_at": r["created_at"],
    }


def add_visit(payload: dict[str, Any]) -> dict[str, Any]:
    water = str(payload.get("water_status") or "unknown").strip().lower()
    if water not in VALID_WATER_STATUS:
        water = "unknown"
    vid = f"v_{uuid.uuid4().hex[:12]}"
    dataset_version = str(payload.get("dataset_version") or "uz-pasture-v2.1").strip()[:64]
    pasture_id = str(payload.get("pasture_id") or "").strip()[:80]
    pasture_name = str(payload.get("pasture_name") or pasture_id).strip()[:160]
    visit_date = str(payload.get("visit_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")).strip()[:20]
    if not _DATE_RE.match(visit_date):
        raise ValueError("visit_date must match YYYY-MM-DD.")
    raw_h = payload.get("grass_height_cm")
    grass_height_cm = None if raw_h in (None, "") else round(max(0.0, min(300.0, float(raw_h))), 1)
    note = str(payload.get("note") or "").strip()[:1500]
    raw_lat = payload.get("lat")
    raw_lon = payload.get("lon")
    lat = None if raw_lat in (None, "") else round(float(raw_lat), 6)
    lon = None if raw_lon in (None, "") else round(float(raw_lon), 6)
    photo_b64 = str(payload.get("photo_b64") or "").strip()
    if len(photo_b64) > 450_000:
        raise ValueError("photo_b64 exceeds 450,000 characters limit.")
    if photo_b64 and not _PHOTO_DATA_URL_RE.match(photo_b64):
        raise ValueError("photo_b64 must be a base64 jpeg/png/webp image data URL.")
    source = str(payload.get("source") or "web").strip()[:32]
    author = str(payload.get("author") or "pastoralist").strip()[:80]
    created_at = str(payload.get("created_at") or datetime.now(timezone.utc).isoformat()).strip()[:48]

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO field_visits
            (id, dataset_version, pasture_id, pasture_name, visit_date, grass_height_cm,
             water_status, note, lat, lon, photo_b64, source, author, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                vid,
                dataset_version,
                pasture_id,
                pasture_name,
                visit_date,
                grass_height_cm,
                water,
                note,
                lat,
                lon,
                photo_b64,
                source,
                author,
                created_at,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM field_visits WHERE id = ?", (vid,)).fetchone()
        return _row_to_dict(row)


def list_visits(
    pasture_id: str | None = None,
    version: str | None = None,
    limit: int = 120,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if version:
        clauses.append("dataset_version = ?")
        params.append(version)
    if pasture_id:
        clauses.append("pasture_id = ?")
        params.append(pasture_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    safe_limit = max(1, min(500, int(limit)))
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM field_visits {where} ORDER BY visit_date DESC, created_at DESC LIMIT ?",
            (*params, safe_limit),
        ).fetchall()
        return [_row_to_dict(r) for r in rows]


def delete_visit(visit_id: str) -> bool:
    with _connect() as conn:
        cur = conn.execute("DELETE FROM field_visits WHERE id = ?", (visit_id,))
        conn.commit()
        return cur.rowcount > 0


def visit_stats(version: str | None = None) -> dict[str, Any]:
    where = "WHERE dataset_version = ?" if version else ""
    params = (version,) if version else ()
    with _connect() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM field_visits {where}", params).fetchone()[0]
        by_source = {
            r[0]: r[1]
            for r in conn.execute(f"SELECT source, COUNT(*) FROM field_visits {where} GROUP BY source", params).fetchall()
        }
        return {"total": int(total), "by_source": by_source}
