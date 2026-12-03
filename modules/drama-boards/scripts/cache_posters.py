#!/usr/bin/env python3
"""Cache official Hongguo cover images to assets/{id}.jpg.

Only https hosts matching pN-novel.byteimg.com are accepted. Bytes are checked
to be a real image. One file per drama id; never reuse another id's file.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import ssl
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

HOST_RE = re.compile(r"^p\d+-novel\.byteimg\.com$")
UA = "duanjuradar-boards/0.1 (+https://duanjuradar.com; public ranking research)"
JPEG = b"\xff\xd8\xff"
PNG = b"\x89PNG\r\n\x1a\n"
WEBP = b"RIFF"
GIF = b"GIF8"


def is_image(data: bytes, content_type: str | None) -> bool:
    if len(data) < 24 or len(data) > 8_000_000:
        return False
    if data.startswith(JPEG) or data.startswith(PNG) or data.startswith(GIF):
        return True
    if data.startswith(WEBP) and data[8:12] == b"WEBP":
        return True
    ctype = (content_type or "").split(";")[0].strip().lower()
    return ctype.startswith("image/") and data.startswith(JPEG)


def allowed_url(url: str) -> str | None:
    try:
        u = urlparse(url)
    except ValueError:
        return None
    if u.scheme != "https" or not HOST_RE.match(u.netloc or ""):
        return None
    if not (u.path or "").startswith("/novel-pic/"):
        return None
    return url


def load_catalog_covers(data_root: Path) -> list[tuple[str, str, str]]:
    rows = []
    for path in sorted((data_root / "dramas").glob("*.json")):
        rec = json.loads(path.read_text(encoding="utf-8"))
        did = str(rec.get("id") or path.stem)
        title = str(rec.get("title") or "")
        cover = (rec.get("meta") or {}).get("cover") or rec.get("cover")
        rows.append((did, title, cover if isinstance(cover, str) else ""))
    return rows


def download(url: str, timeout: int = 25) -> tuple[int, str, bytes, str]:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Referer": "https://hongguoduanju.com/",
            "Accept": "image/jpeg,image/png,image/webp,image/*;q=0.8,*/*;q=0.1",
        },
    )
    with urllib.request.urlopen(req, context=ssl.create_default_context(), timeout=timeout) as resp:
        data = resp.read()
        final = resp.geturl()
        ctype = resp.headers.get("Content-Type") or ""
        return resp.status, final, data, ctype


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--data-root", required=True, help=".../boards-app/data/hongguo")
    p.add_argument("--out", required=True, help="directory for assets/{id}.jpg")
    p.add_argument("--manifest", required=True)
    p.add_argument("--interval", type=float, default=0.4)
    p.add_argument("--limit", type=int, default=0)
    p.add_argument("--force", action="store_true")
    p.add_argument("--reverse", action="store_true")
    args = p.parse_args()
    data_root = Path(args.data_root)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    rows = load_catalog_covers(data_root)
    if args.reverse:
        rows = list(reversed(rows))
    if args.limit:
        rows = rows[: args.limit]
    manifest: dict = {
        "source": "official catalog cover URLs (hongguo meta.cover)",
        "items": {},
        "ok": 0,
        "skipped": 0,
        "failed": 0,
        "missing_url": 0,
        "rejected_url": 0,
    }
    if Path(args.manifest).is_file() and not args.force:
        try:
            prev = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
            if isinstance(prev.get("items"), dict):
                manifest["items"] = prev["items"]
        except json.JSONDecodeError:
            pass
    t0 = time.time()
    for i, (did, title, cover) in enumerate(rows, 1):
        dest = out / f"{did}.jpg"
        rec = {"id": did, "title": title, "source": cover or None, "path": str(dest)}
        if dest.is_file() and dest.stat().st_size > 24 and not args.force:
            rec["status"] = "exists"
            rec["bytes"] = dest.stat().st_size
            manifest["items"][did] = rec
            manifest["skipped"] += 1
            continue
        if not cover:
            rec["status"] = "missing_url"
            manifest["items"][did] = rec
            manifest["missing_url"] += 1
            continue
        safe = allowed_url(cover)
        if not safe:
            rec["status"] = "rejected_url"
            manifest["items"][did] = rec
            manifest["rejected_url"] += 1
            continue
        try:
            time.sleep(args.interval)
            status, final, data, ctype = download(safe)
            if status != 200 or not allowed_url(final) or not is_image(data, ctype):
                rec.update(status="invalid_image", http=status, final=final, content_type=ctype, bytes=len(data))
                manifest["items"][did] = rec
                manifest["failed"] += 1
                print(f"FAIL {did} http={status} ctype={ctype} n={len(data)}")
                continue
            tmp = dest.with_suffix(".part")
            tmp.write_bytes(data)
            tmp.replace(dest)
            rec.update(
                status="ok",
                http=status,
                final=final,
                content_type=ctype,
                bytes=len(data),
                sha256=hashlib.sha256(data).hexdigest(),
            )
            manifest["items"][did] = rec
            manifest["ok"] += 1
        except Exception as exc:
            rec.update(status="error", error=type(exc).__name__)
            manifest["items"][did] = rec
            manifest["failed"] += 1
            print(f"ERR {did} {type(exc).__name__}")
        if i % 50 == 0 or i == len(rows):
            Path(args.manifest).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"{i}/{len(rows)} ok={manifest['ok']} skipped={manifest['skipped']} fail={manifest['failed']} missing={manifest['missing_url']} {time.time()-t0:.0f}s")
    # recount exists as ok-for-gate
    exist_ok = sum(1 for v in manifest["items"].values() if v.get("status") in {"ok", "exists"})
    manifest["cached"] = exist_ok
    manifest["total"] = len(rows)
    Path(args.manifest).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("DONE", "cached", exist_ok, "/", len(rows), "missing_url", manifest["missing_url"], "failed", manifest["failed"])
    return 0 if manifest["failed"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
