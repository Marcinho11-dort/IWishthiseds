"""Text index over approved AgroPulse knowledge (BM25-style + domain synonym normalization)."""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from pathlib import Path

from .config import cfg
from .pasture import store

KNOW_DIR = Path(__file__).resolve().parents[1] / "knowledge"
STOP = set(
    "the a an of to in is are and or for on with what how why does did do can i you your me my we it this that "
    "these those be as at by from tell show explain please work works way make get give here about".split()
)

SYNONYMS = {
    "pastures": "pasture",
    "rangeland": "pasture",
    "steppe": "pasture",
    "meadow": "pasture",
    "yaylov": "pasture",
    "zone": "pasture",
    "herd": "livestock",
    "sheep": "livestock",
    "goats": "livestock",
    "cattle": "livestock",
    "horses": "livestock",
    "animals": "livestock",
    "stocking": "capacity",
    "paddocks": "paddock",
    "rotate": "rotation",
    "rotational": "rotation",
    "moisture": "soil",
    "drought": "soil",
    "et0": "soil",
    "evapotranspiration": "soil",
    "weather": "soil",
    "biomass": "forage",
    "grass": "forage",
    "vegetation": "ndvi",
    "dem": "terrain",
    "elevation": "terrain",
    "calculate": "method",
    "formula": "method",
    "upload": "hackathon",
    "geojson": "hackathon",
    "csv": "hackathon",
    # Uzbek & Russian rangeland synonyms
    "yaylovlar": "pasture",
    "пастбище": "pasture",
    "пастбища": "pasture",
    "suv": "water",
    "водопой": "water",
    "вода": "water",
    "колодец": "water",
    "quduq": "water",
    "yem": "forage",
    "xashak": "forage",
    "корм": "forage",
    "трава": "forage",
    "poda": "livestock",
    "qoramol": "livestock",
    "qo'y": "livestock",
    "echki": "livestock",
    "скот": "livestock",
    "овцы": "livestock",
    "коровы": "livestock",
    "лошади": "livestock",
    "ko'chish": "rotation",
    "almashlab": "rotation",
    "ротация": "rotation",
    "перегон": "rotation",
    "загон": "paddock",
    "uchastka": "paddock",
    "qurg'oqchilik": "soil",
    "namlik": "soil",
    "засуха": "soil",
    "влажность": "soil",
    "почва": "soil",
    "yong'in": "wildfire",
    "пожар": "wildfire",
    "пожарный": "wildfire",
    "holat": "condition",
    "состояние": "condition",
}

_TOKEN_RE = re.compile(r"[0-9A-Za-zА-Яа-яЁёЎўҚқҒғҲҳ'‘`’]+")


def _tok(s: str) -> list[str]:
    words = [w.strip("'‘`’") for w in _TOKEN_RE.findall(s.lower())]
    words = [w for w in words if w and w not in STOP and len(w) > 1]
    return [SYNONYMS.get(w, w) for w in words]


class Index:
    def __init__(self):
        self.chunks: list[dict] = []
        self.df: Counter = Counter()
        self.avg: float = 1.0
        self.key: str = ""

    def build(self, chunks: list[dict], key: str):
        self.chunks = chunks
        self.df = Counter()
        for c in chunks:
            c["_tf"] = Counter(_tok((c["title"] + " ") * 2 + c["text"]))
            c["_len"] = sum(c["_tf"].values()) or 1
            for t in c["_tf"]:
                self.df[t] += 1
        self.avg = sum(c["_len"] for c in chunks) / max(1, len(chunks))
        self.key = key

    def search(self, query: str, k: int = 3) -> list[dict]:
        raw_words = [w.strip("'‘`’") for w in _TOKEN_RE.findall(query.lower())]
        raw_words = [w for w in raw_words if w and w not in STOP and len(w) > 1]
        if not raw_words:
            return []
        q_groups = [[w] + ([SYNONYMS[w]] if w in SYNONYMS and SYNONYMS[w] != w else []) for w in dict.fromkeys(raw_words)]
        n = len(self.chunks)
        scored = []
        for c in self.chunks:
            s = 0.0
            matched = 0
            for grp in q_groups:
                best_f = 0
                best_t = grp[0]
                for cand in grp:
                    f = c["_tf"].get(cand, 0)
                    if f > best_f:
                        best_f = f
                        best_t = cand
                if best_f <= 0:
                    continue
                matched += 1
                idf = math.log(1 + (n - self.df[best_t] + 0.5) / (self.df[best_t] + 0.5))
                s += idf * best_f * 2.2 / (best_f + 1.2 * (0.25 + 0.75 * c["_len"] / self.avg))
            ratio = matched / len(q_groups)
            if s > 0.8 and ratio >= 0.5:
                scored.append((s * (0.4 + ratio), c))
        scored.sort(key=lambda x: -x[0])
        return [
            {"id": c["id"], "title": c["title"], "text": c["text"][:1000], "score": round(s, 2), "source": c["source"]}
            for s, c in scored[:k]
        ]


def _md_chunks(path: Path) -> list[dict]:
    out, title, buf = [], path.stem, []

    def flush():
        txt = "\n".join(buf).strip()
        if txt:
            out.append({"id": f"{path.stem}#{len(out)}", "title": title, "text": txt, "source": f"knowledge/{path.name}"})

    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("#"):
            flush()
            buf.clear()
            title = line.lstrip("# ").strip()
        else:
            buf.append(line)
    flush()
    return out


def collect_chunks() -> list[dict]:
    chunks: list[dict] = []
    for p in sorted(KNOW_DIR.glob("*.md")):
        chunks += _md_chunks(p)
    ds = store.active
    chunks.append({
        "id": "dataset#disclosure",
        "title": "Active dataset transparency and formula",
        "text": (
            f"{ds.title} (version {ds.version}, status={ds.status}). "
            + str(ds.raw.get("disclosure") or "")
            + " Formula: "
            + str((ds.raw.get("method") or {}).get("carrying_capacity_formula") or "")
        ),
        "source": f"dataset:{ds.version}",
    })
    for s in ds.raw.get("sources") or []:
        chunks.append({
            "id": f"source#{s['id']}",
            "title": f"Data Source: {s['title']}",
            "text": f"{s['title']} ({s.get('publisher', '')}). Kind: {s.get('kind')}. {s.get('notes', '')}",
            "source": s["id"],
        })
    for p in ds.pastures:
        nw = ds.nearest_water(p)
        wtxt = f"{nw['name']} ({nw['distance_km']} km, {nw['status']})" if nw else "No mapped water point"
        chunks.append({
            "id": f"pasture#{p['id']}",
            "title": f"Pasture: {p['name']} ({p['province']})",
            "text": (
                f"{p['name']} in {p['province']} covers {p['area_ha']} ha at {p['elevation_m']} m elevation ({p['slope_deg']} deg slope). "
                f"Biome: {p['biome']}. Soil: {p['soil_type']}. Flora: {p['dominant_flora']}. Primary livestock: {p['primary_livestock']}. "
                f"Peak biomass: {p['peak_biomass_kg_ha']} kg DM/ha, peak NDVI: {max(p['ndvi_by_month']):.2f}, "
                f"degradation pressure: {p['degradation_pressure']}/100, {len(p['paddocks'])} paddocks, nearest water: {wtxt}."
            ),
            "source": f"pasture:{p['id']}",
        })
    ing = cfg.STORAGE / "sources"
    if ing.exists():
        for p in sorted(ing.glob("*.json")):
            try:
                rec = json.loads(p.read_text(encoding="utf-8"))
                chunks.append({
                    "id": f"ingested#{rec['id']}",
                    "title": rec.get("title", rec["id"]),
                    "text": rec.get("text", "")[:1200],
                    "source": rec["id"],
                })
            except Exception:
                continue
    return chunks


index = Index()


def rebuild() -> None:
    ds = store.active
    index.build(collect_chunks(), key=f"{ds.version}:{ds.fingerprint}")


def search(query: str, k: int = 3) -> list[dict]:
    ds = store.active
    cur_key = f"{ds.version}:{ds.fingerprint}"
    if index.key != cur_key:
        rebuild()
    return index.search(query, k)
