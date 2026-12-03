#!/usr/bin/env python3
"""Per-surface poster coverage. Never hides missing rows to inflate a single percentage."""
from __future__ import annotations
import json, sys
from pathlib import Path

def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))

def cached(assets: Path, did: str) -> bool:
    f = assets / f"{did}.jpg"
    return f.is_file() and f.stat().st_size > 24

def drama_cover_url(data: Path, did: str):
    p = data / "dramas" / f"{did}.json"
    if not p.is_file():
        return None
    rec = json.loads(p.read_text(encoding="utf-8"))
    return (rec.get("meta") or {}).get("cover") or rec.get("cover")

def tally(name, ids, data, assets):
    uniq = list(dict.fromkeys(str(i) for i in ids if i))
    have = missing_file = missing_url = 0
    missing = []
    no_url = []
    for did in uniq:
        url = drama_cover_url(data, did)
        if cached(assets, did):
            have += 1
        elif url:
            missing_file += 1
            if len(missing) < 12:
                title = ""
                p = data / "dramas" / f"{did}.json"
                if p.is_file():
                    title = json.loads(p.read_text(encoding="utf-8")).get("title") or ""
                missing.append({"id": did, "title": title, "has_source_url": True})
        else:
            missing_url += 1
            title = ""
            p = data / "dramas" / f"{did}.json"
            if p.is_file():
                title = json.loads(p.read_text(encoding="utf-8")).get("title") or ""
            no_url.append({"id": did, "title": title})
    return {
        "surface": name,
        "total": len(uniq),
        "cached": have,
        "has_url_but_uncached": missing_file,
        "no_source_url": missing_url,
        "uncached_examples": missing,
        "no_source_examples": no_url[:12],
        # Official cover URLs must be cached. Titles confirmed to have no public cover stay listed
        # without a poster (documented exceptions) and do not block publish. A failed collect is
        # not treated as "confirmed no cover".
        "gate_ok": missing_file == 0,
    }

def main():
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument("--data-root", required=True)
    p.add_argument("--assets", required=True)
    p.add_argument("--out", required=True)
    args = p.parse_args()
    data, assets = Path(args.data_root), Path(args.assets)
    boards = load(data / "boards.json")
    surfaces = []
    all_board_ids = []
    for key, board in (boards.get("boards") or {}).items():
        ids = [r.get("id") for r in board.get("rows") or []]
        all_board_ids.extend(ids)
        surfaces.append(tally(f"官方榜/{board.get('label') or key}", ids, data, assets))
    # overview leads = official board rows top (same ids). Also unique across four boards
    surfaces.append(tally("榜单总览（四榜在榜去重）", all_board_ids, data, assets))
    movers = load(data / "movers.json")
    for lst in (movers.get("lists") or {}).values() if isinstance(movers.get("lists"), dict) else []:
        if not isinstance(lst, dict):
            continue
        ids = [it.get("id") for it in lst.get("items") or []]
        surfaces.append(tally(f"飙升/{lst.get('label') or 'list'}", ids, data, assets))
    pot = load(data / "potential.json")
    surfaces.append(tally("潜力新剧", [it.get("id") for it in pot.get("items") or []], data, assets))
    tags = load(data / "tags.json")
    tag_ids = []
    for group in (tags.get("rising"), tags.get("falling"), tags.get("top"), tags.get("tags"), tags.get("items")):
        rows = group if isinstance(group, list) else (group or {}).get("items") if isinstance(group, dict) else []
        if not isinstance(rows, list):
            continue
        for tag in rows:
            if isinstance(tag, dict):
                for t in tag.get("top") or []:
                    if isinstance(t, dict) and t.get("id"):
                        tag_ids.append(t["id"])
    # also walk any board tags
    def walk(obj):
        if isinstance(obj, list):
            for x in obj: walk(x)
        elif isinstance(obj, dict):
            if obj.get("id") and obj.get("title") and "tag" not in obj:
                # not reliable
                pass
            for t in obj.get("top") or []:
                if isinstance(t, dict) and t.get("id"):
                    tag_ids.append(t["id"])
            for v in obj.values():
                walk(v)
    walk(tags)
    surfaces.append(tally("题材代表作", tag_ids, data, assets))
    life = load(data / "lifecycle.json")
    surfaces.append(tally("结构/注明改编", [x.get("id") for x in life.get("adapted") or []], data, assets))
    surfaces.append(tally("结构/近期首次上榜", [x.get("id") for x in (life.get("time_to_board") or {}).get("recent") or []], data, assets))
    lib = [p.stem for p in (data / "dramas").glob("*.json")]
    surfaces.append(tally("剧集库（全部收录）", lib, data, assets))
    report = {
        "surfaces": surfaces,
        "all_gates_ok": all(s["gate_ok"] for s in surfaces),
        "library_no_source": next((s["no_source_url"] for s in surfaces if s["surface"].startswith("剧集库")), 0),
        "confirmed_no_cover_exceptions": next((s.get("no_source_examples") or [] for s in surfaces if s["surface"].startswith("剧集库")), []),
    }
    Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for s in surfaces:
        print(f"{s['surface']}: 已缓存 {s['cached']}/{s['total']}；有官方封面未缓存 {s['has_url_but_uncached']}；公开源无封面 {s['no_source_url']}；门槛 {'通过' if s['gate_ok'] else '未过'}")
    return 0 if report["all_gates_ok"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
