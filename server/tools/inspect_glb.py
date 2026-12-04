"""Inspect a .glb: nodes, skins/bones, animation clips, materials, morph targets, bounds."""
import json
import struct
import sys
from pathlib import Path


def load(path):
    b = Path(path).read_bytes()
    magic, ver, length = struct.unpack("<III", b[:12])
    assert magic == 0x46546C67
    clen, ctype = struct.unpack("<II", b[12:20])
    return json.loads(b[20:20 + clen])


def main(path):
    g = load(path)
    print("==", Path(path).name, "generator:", g.get("asset", {}).get("generator"))
    print("scenes", len(g.get("scenes", [])), "nodes", len(g.get("nodes", [])), "meshes", len(g.get("meshes", [])),
          "skins", len(g.get("skins", [])), "images", len(g.get("images", [])), "textures", len(g.get("textures", [])))
    print("materials:", [(m.get("name"), m.get("pbrMetallicRoughness", {}).get("baseColorFactor"),
                          "tex" if "baseColorTexture" in m.get("pbrMetallicRoughness", {}) else "-") for m in g.get("materials", [])])
    for i, m in enumerate(g.get("meshes", [])):
        for p in m["primitives"]:
            acc = g["accessors"][p["attributes"]["POSITION"]]
            print(f"mesh {m.get('name')}: verts={acc['count']} min={acc.get('min')} max={acc.get('max')} attrs={list(p['attributes'])} morph={len(p.get('targets', []))}",
                  "targetNames=", m.get("extras", {}).get("targetNames"))
    names = {i: n.get("name") for i, n in enumerate(g.get("nodes", []))}
    for s in g.get("skins", []):
        print("bones:", [names[j] for j in s["joints"]])
    print("nodes:", [n.get("name") for n in g["nodes"]][:80])
    print("clips:", [a.get("name") for a in g.get("animations", [])])


if __name__ == "__main__":
    for p in sys.argv[1:]:
        main(p)
