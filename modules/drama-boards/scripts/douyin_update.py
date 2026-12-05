#!/usr/bin/env python3
"""Fetch the official Douyin short-drama guest billboard and store a snapshot.

Independent of the Hongguo daily update. Intended host crontab (Asia/Shanghai):
09:00, 14:00, 20:00. Guest GET only, under /aweme/v1/series/: billboard,
suggestion (first page), topic/cards. No cookies, no X-Bogus / a_bogus / msToken,
no watched/list, no novelcatch, no open platform, no extra pages.

New series ids are added to the Douyin catalog. Existing series keep fields the
latest response did not include. The catalog also stores the current suggestion
ids and topic cards in official order; each run replaces those two lists.
Each run writes an immutable timestamped snapshot and appends one observation
per series that actually appeared.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

BEIJING = timezone(timedelta(hours=8))
ORIGIN = "https://api.amemv.com"
HOT_URL = f"{ORIGIN}/aweme/v1/series/billboard/?billboard_type=1&count=10"
NEW_URL = f"{ORIGIN}/aweme/v1/series/billboard/?billboard_type=2&count=10"
SUGGESTION_URL = f"{ORIGIN}/aweme/v1/series/suggestion/?cursor=0&count=12"
TOPIC_URL = f"{ORIGIN}/aweme/v1/series/topic/cards/?topic_row=1&cursor=0&count=13&need_all_topics=true"
SOURCE = f"{ORIGIN}/aweme/v1/series/billboard/"
HOT_CAP = 7
NEW_CAP = 4
UA = "Mozilla/5.0 (compatible; DuanjuRadarBot/1.0; +https://duanjuradar.com/about)"
COVER_HOSTS = (
    "douyinpic.com",
    "douyinstatic.com",
    "byteimg.com",
    "ibyteimg.com",
    "bytecdn.cn",
    "pstatp.com",
    "bytegecko.com",
)

Fetch = Callable[[str], dict]


def now_bj() -> datetime:
    return datetime.now(BEIJING)


def data_dir() -> Path:
    override = os.environ.get("DOUYIN_DATA_DIR")
    if override:
        return Path(override)
    root = Path(os.environ.get("DUANJU_RADAR_ROOT") or Path(__file__).resolve().parents[3])
    return root / "apps" / "web" / "public" / "boards-app" / "data" / "douyin"


def series_id(value) -> str | None:
    if isinstance(value, str) and value.isdigit() and 6 <= len(value) <= 32:
        return value
    return None


def as_str(value) -> str | None:
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def as_num(value) -> int | float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if value != value:  # NaN
        return None
    return value


def https_url(value, hosts: tuple[str, ...] | None = None) -> str | None:
    raw = as_str(value)
    if not raw or not raw.startswith("https://") or "\n" in raw or "\r" in raw:
        return None
    from urllib.parse import urlsplit

    try:
        parts = urlsplit(raw)
    except ValueError:
        return None
    if parts.scheme != "https" or parts.username or parts.password:
        return None
    host = parts.hostname or ""
    if hosts and not any(host == item or host.endswith("." + item) for item in hosts):
        return None
    return raw


def share_url(series: str, value) -> str | None:
    raw = https_url(value)
    if not raw:
        return None
    from urllib.parse import parse_qs, urlsplit

    parts = urlsplit(raw)
    host = (parts.hostname or "").lower()
    if host not in ("www.iesdouyin.com", "iesdouyin.com"):
        return None
    object_id = parse_qs(parts.query).get("object_id", [""])[0]
    if series not in parts.path and series not in object_id:
        return None
    return raw


def cover_of(row: dict) -> str | None:
    cover = row.get("cover_url") if isinstance(row.get("cover_url"), dict) else {}
    urls = cover.get("url_list") if isinstance(cover, dict) else None
    if not isinstance(urls, list):
        return None
    for item in urls:
        url = https_url(item, COVER_HOSTS)
        if url:
            return url
    return None


def tags_of(row: dict) -> list[str]:
    out: list[str] = []
    for key in ("series_content_types_new", "series_content_types"):
        items = row.get(key)
        if not isinstance(items, list):
            continue
        for item in items:
            if isinstance(item, dict):
                name = as_str(item.get("name"))
                if name and name not in out:
                    out.append(name)
    return out[:8]


def parse_series(row, ranked: bool) -> dict | None:
    if not isinstance(row, dict):
        return None
    sid = series_id(row.get("series_id"))
    title = as_str(row.get("series_name")) or as_str(row.get("real_name"))
    if not sid or not title:
        return None
    stats = row.get("stats") if isinstance(row.get("stats"), dict) else {}
    author = row.get("author") if isinstance(row.get("author"), dict) else {}
    share = row.get("share_info") if isinstance(row.get("share_info"), dict) else {}
    item = {
        "id": sid,
        "title": title,
        "cover": cover_of(row),
        "synopsis": as_str(row.get("desc")),
        "account": as_str(author.get("nickname")),
        "episodes": as_num(stats.get("total_episode")),
        "tags": tags_of(row),
        "play_vv": as_num(stats.get("play_vv")),
        "collect_vv": as_num(stats.get("collect_vv")),
        "hot_value": as_num(row.get("hot_value")) if ranked and "hot_value" in row else None,
        "share_url": share_url(sid, share.get("share_url")),
    }
    return item


def parse_billboard(payload: dict, cap: int) -> list[dict]:
    if not isinstance(payload, dict) or payload.get("status_code") != 0:
        raise ValueError("billboard status")
    rows = payload.get("series_infos")
    if not isinstance(rows, list):
        raise ValueError("billboard series_infos")
    out = []
    for row in rows:
        item = parse_series(row, True)
        if item:
            out.append(item)
        if len(out) >= cap:
            break
    return out


def parse_suggestion(payload: dict) -> list[dict]:
    if not isinstance(payload, dict) or payload.get("status_code") != 0:
        raise ValueError("suggestion status")
    rows = payload.get("series_infos")
    if not isinstance(rows, list):
        raise ValueError("suggestion series_infos")
    return [item for row in rows if (item := parse_series(row, False))]


def parse_topics(payload: dict) -> list[dict]:
    if not isinstance(payload, dict) or payload.get("status_code") != 0:
        raise ValueError("topic status")
    cards = payload.get("series_topic_cards")
    if not isinstance(cards, list):
        raise ValueError("topic cards")
    out = []
    for card in cards:
        if not isinstance(card, dict) or not isinstance(card.get("series_infos"), list):
            raise ValueError("topic card")
        name = as_str(card.get("topic_name")) or ""
        series = [item for row in card["series_infos"] if (item := parse_series(row, False))]
        out.append({"name": name, "series": series})
    return out


def guest_get(url: str) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": UA}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            if res.status != 200:
                raise RuntimeError(f"HTTP {res.status} for {url}")
            body = res.read(3_000_000)
    except urllib.error.URLError as exc:
        raise RuntimeError(f"fetch failed for {url}: {exc}") from exc
    try:
        payload = json.loads(body.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"not json: {url}") from exc
    if not isinstance(payload, dict):
        raise RuntimeError(f"not an object: {url}")
    return payload


def collect(fetch: Fetch) -> dict:
    hot = parse_billboard(fetch(HOT_URL), HOT_CAP)
    newest = parse_billboard(fetch(NEW_URL), NEW_CAP)
    suggestion = parse_suggestion(fetch(SUGGESTION_URL))
    topics = parse_topics(fetch(TOPIC_URL))
    for index, row in enumerate(hot, start=1):
        row["hot_rank"] = index
    for index, row in enumerate(newest, start=1):
        row["new_rank"] = index
    return {"hot": hot, "newest": newest, "suggestion": suggestion, "topics": topics}


def _blank_series(sid: str) -> dict:
    return {
        "id": sid,
        "title": "",
        "cover": None,
        "synopsis": None,
        "account": None,
        "episodes": None,
        "tags": [],
        "play_vv": None,
        "collect_vv": None,
        "hot_value": None,
        "share_url": None,
        "hot_rank": None,
        "new_rank": None,
        "topics": [],
    }


def apply_observation(catalog: dict, history: dict, observation: dict, fetched_at: str) -> tuple[dict, dict]:
    """Merge one fetch. Missing metrics stay unset. Series absent this time get no new point."""
    series = dict(catalog.get("series") or {})
    points = {key: list(value) for key, value in (history.get("series") or {}).items()}
    seen: dict[str, dict] = {}

    def put(row: dict, topic: str | None = None, hot_rank=None, new_rank=None) -> None:
        current = seen.get(row["id"])
        if current is None:
            current = dict(row)
            current["hot_rank"] = hot_rank
            current["new_rank"] = new_rank
            current["topics"] = [topic] if topic else []
            seen[row["id"]] = current
            return
        for key in ("title", "cover", "synopsis", "account", "episodes", "play_vv", "collect_vv", "hot_value", "share_url"):
            if row.get(key) is not None:
                current[key] = row[key]
        if row.get("tags"):
            current["tags"] = row["tags"]
        if hot_rank is not None:
            current["hot_rank"] = hot_rank
        if new_rank is not None:
            current["new_rank"] = new_rank
        if topic and topic not in current["topics"]:
            current["topics"].append(topic)

    for row in observation["hot"]:
        put(row, hot_rank=row.get("hot_rank"))
    for row in observation["newest"]:
        put(row, new_rank=row.get("new_rank"))
    for row in observation["suggestion"]:
        put(row)
    for card in observation["topics"]:
        for row in card["series"]:
            put(row, topic=card.get("name") or None)

    for sid, row in seen.items():
        prev = series.get(sid) or _blank_series(sid)
        merged = dict(prev)
        merged["id"] = sid
        for key in ("title", "cover", "synopsis", "account", "episodes", "play_vv", "collect_vv", "hot_value", "share_url"):
            if row.get(key) is not None:
                merged[key] = row[key]
        if row.get("tags"):
            merged["tags"] = row["tags"]
        if row.get("topics"):
            topics = list(merged.get("topics") or [])
            for topic in row["topics"]:
                if topic and topic not in topics:
                    topics.append(topic)
            merged["topics"] = topics
        merged["hot_rank"] = row.get("hot_rank")
        merged["new_rank"] = row.get("new_rank")
        series[sid] = merged
        point = {"at": fetched_at}
        for key in ("hot_rank", "new_rank", "hot_value", "play_vv", "collect_vv"):
            if row.get(key) is not None:
                point[key] = row[key]
        existing = points.setdefault(sid, [])
        if not any(item.get("at") == fetched_at for item in existing):
            existing.append(point)

    hot_ids = {row["id"] for row in observation["hot"]}
    new_ids = {row["id"] for row in observation["newest"]}
    for sid, merged in series.items():
        if sid not in hot_ids:
            merged["hot_rank"] = None
        if sid not in new_ids:
            merged["new_rank"] = None

    # Current lists replace the previous run. Series.topics stays a record of names seen before.
    catalog_out = {
        "updated_at": fetched_at,
        "source": SOURCE,
        "suggestion": [row["id"] for row in observation["suggestion"]],
        "topics": [
            {"name": card.get("name") or "", "series": [row["id"] for row in card["series"]]}
            for card in observation["topics"]
        ],
        "series": series,
    }
    history_out = {"series": points}
    return catalog_out, history_out


def snapshot_document(observation: dict, fetched_at: str) -> dict:
    def brief(row: dict, rank_key: str | None = None) -> dict:
        item = {"series_id": row["id"], "title": row["title"]}
        if rank_key and row.get(rank_key) is not None:
            item["rank"] = row[rank_key]
        for key in ("hot_value", "play_vv", "collect_vv"):
            if row.get(key) is not None:
                item[key] = row[key]
        return item

    return {
        "fetched_at": fetched_at,
        "source": SOURCE,
        "hot": [brief(row, "hot_rank") for row in observation["hot"]],
        "newest": [brief(row, "new_rank") for row in observation["newest"]],
        "suggestion": [brief(row) for row in observation["suggestion"]],
        "topics": [
            {"name": card.get("name") or "", "series": [brief(row) for row in card["series"]]}
            for card in observation["topics"]
        ],
    }


def atomic_write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def read_json(path: Path, default: dict) -> dict:
    if not path.is_file():
        return default
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return default
    return data if isinstance(data, dict) else default


def publish(dest: Path, observation: dict, fetched_at: str) -> Path:
    catalog, history = apply_observation(
        read_json(dest / "catalog.json", {}),
        read_json(dest / "history.json", {}),
        observation,
        fetched_at,
    )
    stamp = datetime.fromisoformat(fetched_at).strftime("%Y%m%dT%H%M%S%z")
    snap_path = dest / "snapshots" / f"{stamp}.json"
    atomic_write(snap_path, snapshot_document(observation, fetched_at))
    atomic_write(dest / "catalog.json", catalog)
    atomic_write(dest / "history.json", history)
    return snap_path


def run(fetch: Fetch, dest: Path, when: datetime | None = None) -> Path:
    moment = when or now_bj()
    fetched_at = moment.isoformat(timespec="seconds")
    observation = collect(fetch)
    return publish(dest, observation, fetched_at)


def main(argv: list[str]) -> int:
    del argv
    dest = data_dir()
    try:
        path = run(guest_get, dest)
    except (RuntimeError, ValueError, urllib.error.URLError) as exc:
        sys.stderr.write(f"douyin_update failed: {exc}\n")
        return 1
    print(f"douyin snapshot {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
