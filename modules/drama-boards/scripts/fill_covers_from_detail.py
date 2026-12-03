#!/usr/bin/env python3
"""For catalog rows without meta.cover, try the official public detail page (original parser)."""
from __future__ import annotations
import json, sys
from pathlib import Path

UA = "duanjuradar-boards/0.1 (+https://duanjuradar.com; public ranking research)"

def main() -> int:
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument("--data-root", required=True)
    p.add_argument("--radar-root", required=True)
    p.add_argument("--out", required=True)
    args = p.parse_args()
    sys.path.insert(0, args.radar_root)
    from radar.core.http import Fetcher, FetchError
    from radar.sources.hongguo.parse import parse_detail_page

    data = Path(args.data_root)
    missing = []
    for path in sorted((data / "dramas").glob("*.json")):
        rec = json.loads(path.read_text(encoding="utf-8"))
        cover = (rec.get("meta") or {}).get("cover") or rec.get("cover")
        if not cover:
            missing.append((path, rec))
    fetch = Fetcher(UA, min_interval=1.0)
    results = []
    for path, rec in missing:
        did = str(rec.get("id") or path.stem)
        title = rec.get("title") or ""
        url = rec.get("url") or f"https://hongguoduanju.com/detail?series_id={did}"
        row = {"id": did, "title": title, "url": url, "cover": None, "status": "missing"}
        try:
            html = fetch.get(url)
            parsed = parse_detail_page(html)
            cover = parsed.get("cover") if isinstance(parsed, dict) else None
            if isinstance(cover, str) and "novel-pic" in cover and cover.startswith("https://"):
                rec.setdefault("meta", {})
                rec["meta"]["cover"] = cover
                rec["meta"]["cover_source"] = "official_detail_page"
                path.write_text(json.dumps(rec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                row.update(cover=cover, status="updated")
            else:
                row["status"] = "no_cover_on_page"
        except Exception as exc:
            row["status"] = f"{type(exc).__name__}"
            row["error"] = str(exc)
        results.append(row)
        print(f"{row['status']} {title} {row.get('cover') or row.get('error') or ''}", flush=True)
    Path(args.out).write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
