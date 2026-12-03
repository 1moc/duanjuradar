#!/usr/bin/env python3
"""Build factual packets for due journal issues using the original period/pick rules."""
from __future__ import annotations
import argparse, calendar, csv, json, shutil, sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from statistics import mean

def dt(s): return date.fromisoformat(s)
def offset(s, n): return (dt(s) + timedelta(days=n)).isoformat()
def period(d, kind):
    x = dt(d)
    if kind == "day":
        return d, d
    if kind == "week":
        first = x - timedelta(days=x.weekday())
        return first.isoformat(), (first + timedelta(days=6)).isoformat()
    return x.replace(day=1).isoformat(), x.replace(day=calendar.monthrange(x.year, x.month)[1]).isoformat()

def load_tables(downloads: Path):
    def rows(name):
        with (downloads / name).open(encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))
    catalog = {r["id"]: r for r in rows("catalog.csv")}
    hot = defaultdict(dict)
    for r in rows("board_daily.csv"):
        if r["board"] == "hot":
            hot[r["date"]][r["id"]] = int(r["rank"])
    daily = defaultdict(dict)
    for r in rows("drama_daily.csv"):
        daily[r["date"]][r["id"]] = r
    tags = defaultdict(dict)
    for r in rows("tag_daily.csv"):
        if r["board"] == "hot":
            tags[r["date"]][r["tag"]] = float(r["heat_share"])
    return catalog, hot, daily, tags

def title(cat, i):
    return (cat.get(i) or {}).get("title") or i

def synopsis_of(data_root: Path, i: str) -> str:
    p = data_root / "dramas" / f"{i}.json"
    if not p.is_file():
        return ""
    rec = json.loads(p.read_text(encoding="utf-8"))
    return ((rec.get("meta") or {}).get("synopsis") or rec.get("synopsis") or "").strip()

def observed_int(row, key):
    if not row:
        return None
    s = row.get(key, "")
    return int(s) if s else None

def packet_for(kind, lo, hi, ds, cat, hot, daily, tags, data_root, today: date):
    ranks = defaultdict(list)
    wins = Counter()
    for d in ds:
        for i, v in hot[d].items():
            ranks[i].append(v)
            if v == 1:
                wins[i] += 1
    if not ranks:
        return None
    leaders = sorted(wins, key=lambda i: (-wins[i], mean(ranks[i]), i))
    staying = sorted((i for i, vs in ranks.items() if min(vs) <= 10),
                     key=lambda i: (-sum(v <= 10 for v in ranks[i]), mean([v for v in ranks[i] if v <= 10]), i))
    top = leaders[0] if leaders else staying[0]
    anchor = staying[0] if kind == "month" else top
    if kind == "week":
        anchor = top
    others = [i for i in leaders + staying if i != anchor]
    other = others[0] if others else None
    actual = len(ds)
    expected = (dt(hi) - dt(lo)).days + 1
    last = ds[-1]
    prev = offset(last, -1)
    sections = []
    if kind == "day":
        if prev in hot:
            entered = set(hot[last]) - set(hot[prev])
            common = set(hot[last]) & set(hot[prev])
            climber = max(common, key=lambda i: (hot[prev][i] - hot[last][i], -hot[last][i])) if common else None
            text = f"与 {prev} 相比，综合榜换入 {len(entered)} 部。"
            if climber and hot[prev][climber] > hot[last][climber]:
                text += f"《{title(cat, climber)}》从第 {hot[prev][climber]} 名升至第 {hot[last][climber]} 名，是留榜剧中升幅最大的一部。"
            sections.append(["谁在换位", text])
            climber_id = climber
        else:
            sections.append(["首期基线", f"当日榜单有 {len(ranks)} 部剧。历史下载从这天开始，后续日报从这里计算名次变化。"])
            climber_id = None
        essays_ids = [anchor]
    elif kind == "week":
        i = staying[0]
        n = sum(r <= 10 for r in ranks[i])
        sections.append(["守榜能力", f"《{title(cat, i)}》有 {n}/{actual} 天进入前十，这些天的平均名次为 {mean(r for r in ranks[i] if r<=10):.1f}。本期共有 {len(staying)} 部不同作品进入过前十。"])
        essays_ids = [anchor] + ([other] if other else [])
        climber_id = None
    else:
        sections.append(["头部格局", f"{len(ranks)} 部作品在本期进入过综合榜，其中 {len(staying)} 部跻身前十，{len(leaders)} 部拿到过冠军。冠军天数与前十天数分别衡量登顶和持续曝光。"])
        essays_ids = [anchor] + ([other] if other else [])
        climber_id = None

    def drama_fact(i):
        ranks_by_day = {d: hot[d][i] for d in ds if i in hot[d]}
        syn = synopsis_of(data_root, i)
        return {
            "id": i,
            "title": title(cat, i),
            "synopsis": syn,
            "tags": (cat.get(i) or {}).get("tags") or "",
            "wins": wins[i],
            "top10_days": sum(v <= 10 for v in ranks[i]),
            "ranks_by_day": ranks_by_day,
            "first_rank": ranks_by_day.get(ds[0]),
            "last_rank": ranks_by_day.get(ds[-1]),
        }

    allowed_dates = list(ds)
    if prev:
        allowed_dates.append(prev)
    allowed_titles = {title(cat, i) for i in ranks}
    facts_dramas = [drama_fact(i) for i in essays_ids]
    return {
        "slug": f"{kind}-{lo}",
        "kind": kind,
        "lo": lo,
        "hi": hi,
        "start": ds[0],
        "end": ds[-1],
        "days": ds,
        "actual": actual,
        "expected": expected,
        "complete": actual == expected and dt(hi) <= today,
        "anchor": facts_dramas[0],
        "other": facts_dramas[1] if len(facts_dramas) > 1 else None,
        "sections": sections,
        "climber_id": climber_id,
        "allowed_dates": sorted(set(allowed_dates)),
        "allowed_titles": sorted(allowed_titles),
        "titles_on_hot": len(ranks),
        "top_count": len(staying),
    }

def existing_coverage(journal_dir: Path):
    """Map slug -> (days, expected) from published markdown."""
    out = {}
    for p in journal_dir.glob("*.md"):
        for line in p.read_text(encoding="utf-8").splitlines():
            if "自然周期" in line and "/" in line:
                # 实际覆盖 ...，自然周期 5/7 天。
                try:
                    frac = line.split("自然周期", 1)[1].strip().split("天")[0].strip()
                    a, b = frac.split("/")
                    out[p.stem] = (int(a), int(b))
                except Exception:
                    pass
                break
    return out

def due_issues(hot, today: date, published: dict[str, tuple[int, int]]):
    days = sorted(hot)
    out = []
    for kind in ("day", "week", "month"):
        groups = defaultdict(list)
        for d in days:
            groups[period(d, kind)].append(d)
        for (lo, hi), ds in sorted(groups.items()):
            expected = (dt(hi) - dt(lo)).days + 1
            actual = len(ds)
            slug = f"{kind}-{lo}"
            period_complete = actual == expected and dt(hi) <= today
            pub = published.get(slug)
            if kind == "month" and not period_complete:
                continue  # 未到期月报不新写；已发布阶段刊保持可见
            if kind == "week" and not period_complete:
                continue
            if kind in {"week", "month"} and period_complete:
                if pub and pub[0] == expected:
                    continue  # 已有完整期次，不重写
                out.append((kind, lo, hi, ds, "replace" if pub else "new"))
                continue
            if kind == "day":
                if pub:
                    continue
                out.append((kind, lo, hi, ds, "new"))
    return out

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--downloads", required=True)
    p.add_argument("--data-root", required=True)
    p.add_argument("--existing-journal", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--today", default=date.today().isoformat())
    args = p.parse_args()
    today = dt(args.today)
    cat, hot, daily, tags = load_tables(Path(args.downloads))
    published = existing_coverage(Path(args.existing_journal))
    due = due_issues(hot, today, published)
    packets = []
    for kind, lo, hi, ds, action in due:
        pkt = packet_for(kind, lo, hi, ds, cat, hot, daily, tags, Path(args.data_root), today)
        if not pkt:
            continue
        pkt["action"] = action
        packets.append(pkt)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"today": args.today, "packets": packets}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for pkt in packets:
        print(f"{pkt['slug']} {pkt['action']} {pkt['actual']}/{pkt['expected']} anchor={pkt['anchor']['title']}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
