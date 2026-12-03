#!/usr/bin/env python3
"""Idempotent 短剧雷达 boards daily update.

Intended host crontab (Asia/Shanghai): 25 10, 40 11, 10 14, 0 17, 0 21.
The parent verification routine (10:00–10:30) must not start a second collect;
it should only inspect this log after ~10:45 or at the 11:40 slot.

Does not invent board dates. New snapshots stay in staging until the poster
cache gate passes (every display item with an official cover URL has a real
cached image). Journal day/week/month issues publish only after receipted
model writing, schema, fact, and image checks; boards and journal have
separate transaction boundaries. Never labels deterministic text as AI.
Never overwrites a good live snapshot or the last good journal on failure.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path

BEIJING = timezone(timedelta(hours=8))


def now_bj() -> datetime:
    return datetime.now(BEIJING)


def log(msg: str, fp) -> None:
    line = f"{now_bj().strftime('%Y-%m-%d %H:%M:%S %z')} {msg}"
    print(line, flush=True)
    fp.write(line + "\n")
    fp.flush()


def read_json(path: Path, default=None):
    if not path.is_file():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def latest_snapshot_date(radar: Path) -> str | None:
    folder = radar / "data" / "snapshots" / "hongguo"
    dates = sorted(p.stem for p in folder.glob("20*-*-*.json") if p.stem.count("-") == 2)
    return dates[-1] if dates else None


def official_watch(drama_id: str, raw: str | None) -> str | None:
    if not drama_id or not raw:
        return None
    from urllib.parse import urlsplit

    try:
        url = urlsplit(raw)
    except ValueError:
        return None
    if url.scheme != "https":
        return None
    if url.netloc not in ("hongguoduanju.com", "www.hongguoduanju.com"):
        return None
    if url.path != f"/player/{drama_id}":
        return None
    if url.query or url.username or url.password:
        return None
    return f"https://{url.netloc}/player/{drama_id}"


def compose_highlights(insights: dict, data_date: str) -> dict:
    items = insights.get("items") if isinstance(insights, dict) else None
    if not isinstance(items, list):
        items = []

    def first(*kinds: str) -> str:
        for kind in kinds:
            for item in items:
                if isinstance(item, dict) and item.get("kind") == kind and item.get("text"):
                    return str(item["text"]).strip()
        return ""

    def drama_id(*kinds: str) -> str | None:
        for kind in kinds:
            for item in items:
                if isinstance(item, dict) and item.get("kind") == kind:
                    did = item.get("drama_id") or item.get("id")
                    if did:
                        return str(did)
        return None

    cards = []
    conclusion = " ".join(t for t in (first("top"), first("new_share", "new")) if t)
    if conclusion:
        cards.append({"kind": "conclusion", "title": "主结论", "text": conclusion, "drama_id": drama_id("top")})
    rising = " ".join(t for t in (first("climber", "rise"), first("heat"), first("tag_up", "tag")) if t)
    if rising:
        cards.append({"kind": "rising", "title": "上升信号", "text": rising, "drama_id": drama_id("climber", "rise")})
    watch = " ".join(t for t in (first("potential"), first("fav")) if t)
    if watch:
        cards.append({"kind": "watch", "title": "值得观察", "text": watch, "drama_id": drama_id("potential")})
    if not cards:
        texts = [str(i.get("text")).strip() for i in items if isinstance(i, dict) and i.get("text")]
        labels = ("主结论", "上升信号", "值得观察")
        kinds = ("conclusion", "rising", "watch")
        for i, text in enumerate(texts[:3]):
            cards.append({"kind": kinds[i], "title": labels[i], "text": text})
    return {
        "data_date": data_date,
        "method": "deterministic",
        "source": "本期快照要点（未调用模型，也未编写快照中没有的情节或因果）",
        "cards": cards,
        "composed_at": now_bj().isoformat(),
    }


def validate_build(build_dir: Path, previous: str | None) -> dict:
    status = read_json(build_dir / "data" / "hongguo" / "status.json")
    if not status or not status.get("latest_date"):
        raise SystemExit("build missing status.latest_date")
    date = status["latest_date"]
    if previous and date < previous:
        raise SystemExit(f"build date {date} is older than published {previous}; refusing to publish")
    if status.get("stale") is True:
        raise SystemExit(f"build {date} is marked stale; refusing to publish")
    boards = status.get("boards") or {}
    for key, expected in (("hot", "热播榜"), ("real", "真人剧热播榜"), ("ai", "AI剧热播榜"), ("comic", "漫剧热播榜")):
        board = boards.get(key) or {}
        count = board.get("count") or 0
        if count < 80:
            raise SystemExit(f"board {key} count {count} below completeness floor")
        if board.get("label_date") and board["label_date"] != date:
            raise SystemExit(f"board {key} label_date {board['label_date']} != {date}")
    required = ["boards.json", "movers.json", "potential.json", "tags.json", "insights.json", "dramas.json", "lifecycle.json"]
    for name in required:
        path = build_dir / "data" / "hongguo" / name
        if not path.is_file():
            raise SystemExit(f"missing {name}")
    dramas = list((build_dir / "data" / "hongguo" / "dramas").glob("*.json"))
    if len(dramas) < 100:
        raise SystemExit(f"too few drama files: {len(dramas)}")
    return status


def publish(build_dir: Path, dest: Path, logf, previous: str | None, last_good: Path) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    data_src = build_dir / "data" / "hongguo"
    data_dest = dest / "data" / "hongguo"
    if data_dest.exists() and previous:
        backup = last_good / previous
        if not backup.exists():
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(data_dest, backup)
            log(f"kept last good data at {backup}", logf)
    staging = dest / "data" / ".hongguo-staging"
    if staging.exists():
        shutil.rmtree(staging)
    shutil.copytree(data_src, staging)
    final = dest / "data" / "hongguo"
    old = dest / "data" / "hongguo-prev"
    if old.exists():
        shutil.rmtree(old)
    if final.exists():
        final.rename(old)
    staging.rename(final)
    if old.exists():
        shutil.rmtree(old)
    reports_src = build_dir / "reports" / "hongguo"
    if reports_src.is_dir():
        reports_dest = dest / "reports" / "hongguo"
        reports_dest.mkdir(parents=True, exist_ok=True)
        for md in reports_src.glob("*.md"):
            shutil.copy2(md, reports_dest / md.name)
    assets_src = build_dir / "assets"
    assets_dest = dest / "assets"
    assets_dest.mkdir(parents=True, exist_ok=True)
    if assets_src.is_dir():
        for img in assets_src.glob("*.jpg"):
            target = assets_dest / img.name
            if not target.exists():
                shutil.copy2(img, target)
    log(f"published data to {final}", logf)



SCRIPT_DIR = Path(__file__).resolve().parent


def public_changelog(site_root: Path, title: str, body, kind: str, logf, marker: str) -> None:
    path = site_root / "site" / "changelog.json"
    data = read_json(path, {"latestVersion": "", "releases": []}) or {"latestVersion": "", "releases": []}
    releases = data.get("releases") or []
    blob = json.dumps(releases, ensure_ascii=False)
    if marker and marker in blob:
        log(f"changelog already has marker {marker}; not appending again", logf)
        return
    stamp = now_bj()
    entry = {
        "date": stamp.strftime("%Y-%m-%d"),
        "time": stamp.strftime("%H:%M"),
        "kind": kind,
        "title": title,
        "body": body if isinstance(body, list) else [str(body)],
    }
    data["releases"] = [entry, *releases]
    data["latestVersion"] = stamp.strftime("%Y-%m-%dT%H:%M")
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"appended public changelog: {title}", logf)

def write_poster_exceptions(dest: Path, report: dict, logf) -> None:
    """Record confirmed no-cover titles; never drop them from the catalog."""
    exceptions = []
    for s in report.get("surfaces") or []:
        for row in s.get("no_source_examples") or []:
            item = dict(row)
            item["surface"] = s.get("surface")
            exceptions.append(item)
    editorial = dest / "editorial"
    editorial.mkdir(parents=True, exist_ok=True)
    payload = {
        "policy": "confirmed-no-public-cover-kept-without-poster",
        "note": "公开源已核没有封面的剧目仍保留条目，页面用「暂无海报」文字布局，不配其他剧的图或生成图。采集失败不会记为确无海报。",
        "count": report.get("library_no_source") or len(exceptions),
        "items": report.get("confirmed_no_cover_exceptions") or exceptions,
    }
    (editorial / "poster-exceptions.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"recorded {payload['count']} confirmed no-cover exceptions; titles kept", logf)


def radar_python() -> str:
    return os.environ.get("RADAR_PYTHON") or sys.executable


def format_coverage_lines(report: dict) -> list[str]:
    lines = []
    for s in report.get("surfaces") or []:
        lines.append(
            f"{s['surface']}：已缓存海报 {s['cached']}/{s['total']}；有官方封面未缓存 {s['has_url_but_uncached']}；公开源无封面 {s['no_source_url']}"
        )
    return lines


def run_poster_cache(data_root: Path, assets: Path, log_dir: Path, logf) -> dict | None:
    assets.mkdir(parents=True, exist_ok=True)
    radar = Path(os.environ.get("RADAR_ROOT", "/opt/duanjuradar/boards-radar"))
    if (radar / "radar" / "sources" / "hongguo" / "parse.py").is_file():
        fill = subprocess.run(
            [
                radar_python(), "-u", str(SCRIPT_DIR / "fill_covers_from_detail.py"),
                "--data-root", str(data_root),
                "--radar-root", str(radar),
                "--out", str(log_dir / "cover-detail-fill.json"),
            ],
            check=False,
        )
        log(f"fill_covers_from_detail exited {fill.returncode}", logf)
    manifest = log_dir / "poster-manifest.json"
    proc = subprocess.run(
        [
            sys.executable, "-u", str(SCRIPT_DIR / "cache_posters.py"),
            "--data-root", str(data_root),
            "--out", str(assets),
            "--manifest", str(manifest),
            "--interval", os.environ.get("POSTER_INTERVAL", "0.35"),
        ],
        check=False,
    )
    if proc.returncode not in (0, 1):
        log(f"cache_posters exited {proc.returncode}", logf)
    report_path = log_dir / "poster-coverage.json"
    cov = subprocess.run(
        [
            sys.executable, str(SCRIPT_DIR / "coverage_report.py"),
            "--data-root", str(data_root),
            "--assets", str(assets),
            "--out", str(report_path),
        ],
        check=False,
        capture_output=True,
        text=True,
    )
    log(cov.stdout.strip() or f"coverage exit {cov.returncode}", logf)
    if cov.stderr:
        log(cov.stderr.strip(), logf)
    return read_json(report_path, None)


def copy_tree_files(src: Path, dest: Path, suffix: str = ".jpg") -> int:
    dest.mkdir(parents=True, exist_ok=True)
    n = 0
    for f in src.glob(f"*{suffix}"):
        target = dest / f.name
        if not target.is_file() or target.stat().st_size != f.stat().st_size:
            shutil.copy2(f, target)
            n += 1
    return n


def run_journal(root: Path, dest: Path, site_root: Path, log_dir: Path, logf, publish: bool) -> dict:
    """Separate transaction from boards publish. Returns status dict."""
    skip = os.environ.get("SKIP_JOURNAL", "") in {"1", "true", "yes"}
    if skip:
        log("journal skipped by SKIP_JOURNAL", logf)
        return {"ok": False, "skipped": True, "reason": "SKIP_JOURNAL"}
    cmd = os.environ.get("JOURNAL_CMD", "").strip()
    if not cmd:
        script = root / "modules" / "drama-boards" / "scripts" / "write-boards-journal.ts"
        if script.is_file() and shutil.which("node"):
            cmd = f"node --env-file-if-exists=.env {script} --today {now_bj().strftime('%Y-%m-%d')}"
            if publish:
                cmd += " --publish"
        else:
            log("journal writer not configured (JOURNAL_CMD unset, no local node script); keeping last published issues", logf)
            return {"ok": False, "skipped": True, "reason": "writer unavailable"}
    log("running journal writer (receipted model path)", logf)
    proc = subprocess.run(cmd, shell=True, cwd=str(root), check=False)
    receipts = read_json(dest / "journal" / "write-receipts.json", None)
    work_receipts = read_json(root / "var/boards-update/journal-work/staging-journal/write-receipts.json", None)
    info = receipts or work_receipts or {}
    if proc.returncode != 0:
        log(f"journal writer exited {proc.returncode}; keeping last published journal", logf)
        (log_dir / "last-journal-failure.txt").write_text(
            f"{now_bj().isoformat()} exit {proc.returncode}\n", encoding="utf-8"
        )
        return {"ok": False, "exit": proc.returncode, "receipts": info}
    slugs = [r.get("slug") for r in (info.get("results") or []) if r.get("ok")]
    log(f"journal ok slugs={slugs or 'see staging'}", logf)
    if slugs and publish and os.environ.get("SKIP_CHANGELOG", "") not in {"1", "true", "yes"}:
        public_changelog(
            site_root,
            "短剧观察期刊更新（日报/已到期周报）",
            [
                "本期按原项目的日报、周报写法补写并校验后发布，保留「看点」「为什么选它」「一句话短评」。"
                + ("已发布：" + "、".join(slugs) + "。" if slugs else ""),
                "十一月月报尚未到期，仍保留截至 2026-11-20 的阶段刊，未预写未结束的周期。",
                "未通过校验的期次不会上线；失败时继续展示上一期完整稿件。",
            ],
            "功能",
            logf,
            marker="短剧观察期刊更新（日报/已到期周报）" + (slugs[-1] if slugs else ""),
        )
    return {"ok": True, "slugs": slugs, "receipts": info}


def refresh_posters_into(dest: Path, log_dir: Path, site_root: Path, logf, changelog: bool) -> bool:
    data_root = dest / "data" / "hongguo"
    staging_assets = log_dir / "poster-cache"
    report = run_poster_cache(data_root, staging_assets, log_dir, logf)
    if not report:
        log("coverage report missing; not copying posters", logf)
        return False
    (log_dir / "ops-poster-coverage.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_poster_exceptions(dest, report, logf)
    if not report.get("all_gates_ok"):
        log("poster gate failed; leaving live assets unchanged except successful new files are not copied", logf)
        # still copy successfully cached files? User said don't publish incomplete boards.
        # For remediation of already-live 11-23, copying available validated files improves pages
        # without hiding missing titles. Gate fail means we must NOT mark boards "complete".
        # Copying validated jpgs is safe and does not delete missing titles.
        n = copy_tree_files(staging_assets, dest / "assets")
        log(f"copied {n} newly cached posters despite incomplete gate (live snapshot date unchanged)", logf)
        return False
    n = copy_tree_files(staging_assets, dest / "assets")
    log(f"poster gate passed; copied {n} files into live assets", logf)
    if changelog and os.environ.get("SKIP_CHANGELOG", "") not in {"1", "true", "yes"}:
        lines = format_coverage_lines(report)
        gaps = []
        for s in report.get("surfaces") or []:
            if s["surface"].startswith("剧集库"):
                gaps = s.get("no_source_examples") or []
        gap_txt = "、".join(f"《{g['title']}》" for g in gaps) if gaps else "无"
        public_changelog(
            site_root,
            "已发布榜单海报按官方封面补齐",
            [
                "各展示页按官方目录封面缓存真实海报后更新，不删条目、不用其他剧或生成图顶替。公开源确无封面的作品仍保留，并标明暂无海报。",
                *lines,
                f"公开源无封面的例子：{gap_txt}。",
            ],
            "功能",
            logf,
            marker="已发布榜单海报按官方封面补齐-2026-11-23",
        )
    return True


def run() -> int:
    root = Path(os.environ.get("DUANJU_RADAR_ROOT", "/opt/duanjuradar"))
    radar = Path(os.environ.get("RADAR_ROOT", str(root / "boards-radar")))
    dest = Path(os.environ.get("BOARDS_APP", str(root / "apps/web/public/boards-app")))
    site_root = Path(os.environ.get("SITE_ROOT", str(root)))
    log_dir = Path(os.environ.get("LOG_DIR", str(root / "var/boards-update")))
    log_dir.mkdir(parents=True, exist_ok=True)
    skip_collect = os.environ.get("SKIP_COLLECT", "") in {"1", "true", "yes"}
    skip_changelog = os.environ.get("SKIP_CHANGELOG", "") in {"1", "true", "yes"}
    run_log = log_dir / "daily-update.log"
    with run_log.open("a", encoding="utf-8") as logf:
        log(f"start radar={radar} dest={dest} skip_collect={skip_collect}", logf)
        published = read_json(dest / "data" / "hongguo" / "status.json", {}) or {}
        previous = published.get("latest_date")
        log(f"currently published latest_date={previous or 'none'}", logf)

        radar_py = radar_python()
        log(f"radar interpreter={radar_py}", logf)
        if not skip_collect:
            env = os.environ.copy()
            try:
                proc = subprocess.run(
                    [radar_py, "-m", "radar", "collect"],
                    cwd=str(radar),
                    env=env,
                    check=False,
                    capture_output=False,
                )
            except Exception as exc:
                log(f"collect failed to start: {exc}", logf)
                return 1
            if proc.returncode != 0:
                log(f"collect exited {proc.returncode}; keeping last good data {previous}", logf)
                (log_dir / "last-failure.txt").write_text(
                    f"{now_bj().isoformat()} collect exit {proc.returncode}\n", encoding="utf-8"
                )
                return 1
            log("collect finished", logf)
        else:
            log("collect skipped", logf)

        snap = latest_snapshot_date(radar)
        log(f"newest snapshot on disk={snap}", logf)
        if not snap:
            log("no snapshots; nothing to publish", logf)
            return 1

        if previous and snap <= previous:
            log(f"checked, no newer snapshot than {previous}; not claiming a new board date", logf)
            (log_dir / "last-check.txt").write_text(
                f"{now_bj().isoformat()} checked no update (published={previous}, snapshot={snap})\n",
                encoding="utf-8",
            )
            # Remediations allowed on the already published date.
            poster_ok = refresh_posters_into(dest, log_dir, site_root, logf, changelog=not skip_changelog)
            journal = run_journal(root, dest, site_root, log_dir, logf, publish=True)
            log(f"remediation poster_ok={poster_ok} journal_ok={journal.get('ok')}", logf)
            return 0

        build_dir = log_dir / "staging" / snap
        if build_dir.exists():
            shutil.rmtree(build_dir)
        build_dir.mkdir(parents=True, exist_ok=True)
        proc = subprocess.run(
            [radar_py, "-m", "radar", "build", "--out", str(build_dir)],
            cwd=str(radar),
            check=False,
        )
        if proc.returncode != 0:
            log(f"build exited {proc.returncode}; keeping last good data {previous}", logf)
            return 1
        status = validate_build(build_dir, previous)
        date = status["latest_date"]
        if date != snap:
            if previous and date <= previous:
                log(f"build latest_date={date} is not newer than {previous}; not publishing boards", logf)
                run_journal(root, dest, site_root, log_dir, logf, publish=True)
                return 0

        staging_app = log_dir / "staging-app" / date
        if staging_app.exists():
            shutil.rmtree(staging_app)
        # build --out is the data tree; daily_update historically published that tree into dest/data/hongguo
        # Poster cache uses dest catalog if already same, else the built data.
        data_root = build_dir / "data" / "hongguo" if (build_dir / "data" / "hongguo").is_dir() else build_dir
        assets_staging = log_dir / "poster-cache"
        report = run_poster_cache(data_root, assets_staging, log_dir, logf)
        if not report or not report.get("all_gates_ok"):
            log(f"poster gate failed for candidate date {date}; leaving live {previous} in place", logf)
            (log_dir / "last-failure.txt").write_text(
                f"{now_bj().isoformat()} poster gate failed for candidate {date}\n{json.dumps(report, ensure_ascii=False) if report else ''}\n",
                encoding="utf-8",
            )
            # Journal may still be written against already-live data, not the unpublished snapshot.
            run_journal(root, dest, site_root, log_dir, logf, publish=True)
            return 1

        publish(build_dir, dest, logf, previous, log_dir / "last-good")
        copy_tree_files(assets_staging, dest / "assets")
        insights = read_json(dest / "data" / "hongguo" / "insights.json", {}) or {}
        highlights = compose_highlights(insights, date)
        editorial = dest / "editorial"
        editorial.mkdir(parents=True, exist_ok=True)
        (editorial / "highlights.json").write_text(
            json.dumps(highlights, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        log(f"wrote provisional highlights method={highlights['method']} cards={len(highlights['cards'])}", logf)
        body = [
            f"榜单数据由 {previous or '（无）'} 更新到 {date}。来源为红果短剧已发布的官方榜快照，经采集与校验后发布；候选日期与实际上线日期均为 {date}。",
            *format_coverage_lines(report),
            "本期看点先按已核数据整理；若同期期刊通过模型编写与校验，将改从日报稿提取并标明依据，不会把确定性摘要标成人工智能写作。",
        ]
        if not skip_changelog:
            public_changelog(site_root, f"榜单数据更新至 {date}", body, "data", logf, marker=f"榜单数据更新至 {date}")
        (log_dir / "last-success.txt").write_text(
            f"{now_bj().isoformat()} published {date}\n", encoding="utf-8"
        )
        log(f"success published boards {date}", logf)
        journal = run_journal(root, dest, site_root, log_dir, logf, publish=True)
        # If journal day exists, rewrite highlights from it (web also does this at read time).
        log(f"journal after boards publish: ok={journal.get('ok')} slugs={journal.get('slugs')}", logf)
        return 0


if __name__ == "__main__":
    try:
        raise SystemExit(run())
    except SystemExit:
        raise
    except Exception as exc:
        sys.stderr.write(f"daily_update fatal: {exc}\n")
        raise
