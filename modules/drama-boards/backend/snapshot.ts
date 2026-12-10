// Local snapshot readers for the operator-uploaded boards-app data. No network.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { EDITION_PUBLIC_DIR, editionStatus } from "../edition-status.ts";
import { describePlatforms, hongguoDayPage, snapshotDay, type DayFacts } from "../geo-facts.ts";
import { parseBoards, parseStatus, snapshotPublicPath } from "./client.ts";
import { EDITION_ATTRIBUTION } from "./format.ts";
import { loadHemaCatalog, loadXifanCatalog } from "./partners.ts";
import { officialWatchUrl } from "./watch.ts";
import type { LoadResult } from "./types.ts";

const ROOT = path.join(REPO_ROOT, EDITION_PUBLIC_DIR);

function ok<T>(data: T, rel: string): LoadResult<T> {
  return { ok: true, fetchedAt: new Date().toISOString(), sourceUrl: snapshotPublicPath(rel), data };
}

function missing(rel: string, message: string): Extract<LoadResult<never>, { ok: false }> {
  return {
    ok: false,
    reason: "not_found",
    message,
    fetchedAt: new Date().toISOString(),
    sourceUrl: snapshotPublicPath(rel),
  };
}

function readJson(rel: string): unknown | null {
  const file = path.join(ROOT, rel);
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}

export type CatalogDrama = {
  id: string;
  title: string;
  tags: string[];
  last_seen?: string;
  best?: Record<string, number>;
  ranks?: Record<string, number>;
  heat?: number;
  cover?: string | null;
};

export type DramaCredit = { id: string; name: string; role: string | null; portrait: string | null };
export type DramaRelated = { id: string; title: string; reason: "cast" | "tag"; poster: string | null };

export type DramaDetail = {
  id: string;
  title: string;
  url: string | null;
  watch_url: string | null;
  kind: string | null;
  meta: {
    tags: string[];
    detail_tags?: string[];
    synopsis?: string | null;
    cover?: string | null;
    first_visible?: string | null;
    episodes?: number | null;
    first_seen?: string | null;
    last_seen?: string | null;
  };
  best_ranks: Record<string, number>;
  ranks: Record<string, number>;
  metrics: { heat: number | null; fav: number | null; like: number | null; rating: number | null };
  latest: Record<string, unknown>;
  points: Array<Record<string, unknown>>;
  credits: DramaCredit[];
  related: DramaRelated[];
};

export type ActorSummary = {
  id: string;
  name: string;
  labels: string[];
  portrait: string | null;
  listed: number;
  works: number;
  heat: number;
  rank: number | null;
  description?: string | null;
};

export type ActorDetail = ActorSummary & {
  profile_url: string | null;
  official_works: Array<{ title: string; url: string }>;
  roles: Array<{ id: string; title: string; heat?: number; first_visible?: string | null; episodes?: number | null; tags: string[]; roles: string[]; listed: boolean }>;
};

export type JournalKind = "day" | "week" | "month" | "other";
export type JournalPick = {
  id: string;
  title: string;
  heading?: string | null;
  episodes?: number | null;
  tags: string[];
  plot: string;
  highlight: string;
  reason: string;
  verdict: string;
  synopsis?: string | null;
};
export type JournalIssue = {
  slug: string;
  title: string;
  date: string | null;
  kind: JournalKind;
  excerpt: string;
  headline?: string | null;
  deck?: string | null;
  start?: string | null;
  end?: string | null;
  expected?: number;
  days?: number;
};
export type JournalBody = JournalIssue & {
  markdown: string;
  download: string;
  poster: string | null;
  period_label: string;
  picks: JournalPick[];
  sections: Array<[string, string]>;
  audience?: string | null;
  comparison?: string | null;
  focus?: string | null;
  metric?: string | null;
  ranking: Array<[string, string, string]>;
  genres: Array<[string, number]>;
  titles?: number | null;
  prev_slug: string | null;
  next_slug: string | null;
  dayFacts: DayFacts | null;
};

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const asStr = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const asNum = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const asArr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];

let catalogCache: { at: number; items: CatalogDrama[] } | null = null;
let creditsCache: { at: number; actors: Record<string, RawCredit>; byTitle: Record<string, string[]> } | null = null;
let profilesCache: { at: number; items: Record<string, RawProfile> } | null = null;

type RawCredit = {
  name: string;
  works: Record<string, string[]>;
  avatar?: string;
  profile_url?: string;
  portrait?: string;
  labels?: string[];
  description?: string;
  officialWorks?: Array<{ title?: string; url?: string }>;
};
type RawProfile = {
  id?: string;
  name?: string;
  labels?: string[];
  description?: string;
  profile_url?: string;
  avatar?: string;
  works?: Array<{ id: string; title: string; url?: string }>;
};

export function loadCatalog(): CatalogDrama[] {
  const now = Date.now();
  if (catalogCache && now - catalogCache.at < 60_000) return catalogCache.items;
  const raw = asRecord(readJson("data/hongguo/dramas.json"));
  const items: CatalogDrama[] = [];
  for (const it of asArr(raw?.items)) {
    const o = asRecord(it);
    const id = o ? asStr(o.id) : null;
    const title = o ? asStr(o.title) : null;
    if (!o || !id || !title) continue;
    const ranks: Record<string, number> = {};
    const ranksRaw = asRecord(o.ranks);
    if (ranksRaw) for (const [k, v] of Object.entries(ranksRaw)) {
      const n = asNum(v);
      if (n != null) ranks[k] = n;
    }
    const best: Record<string, number> = {};
    const bestRaw = asRecord(o.best);
    if (bestRaw) for (const [k, v] of Object.entries(bestRaw)) {
      const n = asNum(v);
      if (n != null) best[k] = n;
    }
    items.push({
      id, title,
      tags: asArr(o.tags).filter((t): t is string => typeof t === "string"),
      last_seen: asStr(o.last_seen) ?? undefined,
      best, ranks,
      heat: asNum(o.heat) ?? undefined,
      cover: localPoster(id, asStr(o.cover) ?? asStr((asRecord(o.meta) ?? {}).cover)),
    });
  }
  catalogCache = { at: now, items };
  return items;
}

function loadCredits(): { actors: Record<string, RawCredit>; byTitle: Record<string, string[]> } {
  const now = Date.now();
  if (creditsCache && now - creditsCache.at < 60_000) return creditsCache;
  const file = path.join(ROOT, "assets/credits.js");
  const empty = { actors: {} as Record<string, RawCredit>, byTitle: {} as Record<string, string[]> };
  if (!existsSync(file)) return empty;
  const text = readFileSync(file, "utf8");
  const prefix = "window.CREDITS = ";
  if (!text.startsWith(prefix)) return empty;
  let body = text.slice(prefix.length).trim();
  if (body.endsWith(";")) body = body.slice(0, -1);
  try {
    const raw = JSON.parse(body) as { actors?: Record<string, RawCredit>; byTitle?: Record<string, string[]> };
    creditsCache = { at: now, actors: raw.actors ?? {}, byTitle: raw.byTitle ?? {} };
    return creditsCache;
  } catch {
    return empty;
  }
}

function loadProfiles(): Record<string, RawProfile> {
  const now = Date.now();
  if (profilesCache && now - profilesCache.at < 60_000) return profilesCache.items;
  const raw = asRecord(readJson("data/hongguo/actor_profiles.json")) ?? {};
  const out: Record<string, RawProfile> = {};
  for (const [id, val] of Object.entries(raw)) {
    const o = asRecord(val);
    if (o) out[id] = o as RawProfile;
  }
  profilesCache = { at: now, items: out };
  return out;
}

function portraitSrc(portrait: string | null | undefined): string | null {
  if (!portrait) return null;
  if (portrait.startsWith("assets/")) return `/boards-app/${portrait}`;
  if (portrait.startsWith("/")) return portrait;
  return null;
}

const coverIndex: { at: number; map: Map<string, string> } = { at: 0, map: new Map() };

function catalogCoverMap(): Map<string, string> {
  const now = Date.now();
  if (coverIndex.map.size && now - coverIndex.at < 60_000) return coverIndex.map;
  const map = new Map<string, string>();
  const dir = path.join(ROOT, "data/hongguo/dramas");
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      const raw = asRecord(JSON.parse(readFileSync(path.join(dir, name), "utf8")));
      const id = raw ? asStr(raw.id) : name.replace(/\.json$/, "");
      const cover = raw ? (asStr((asRecord(raw.meta) ?? {}).cover) ?? asStr(raw.cover)) : null;
      if (id && cover) map.set(id, cover);
    }
  }
  coverIndex.at = now;
  coverIndex.map = map;
  return map;
}

export function localPoster(id: string, cover?: string | null): string | null {
  const rel = `assets/${id}.jpg`;
  if (id && existsSync(path.join(ROOT, rel))) return `/boards-app/${rel}`;
  if (cover) return cover;
  return (id ? catalogCoverMap().get(id) : undefined) ?? null;
}

export function rankActors(): ActorSummary[] {
  const catalog = new Map(loadCatalog().map((d) => [d.id, d]));
  const credits = loadCredits();
  const profiles = loadProfiles();
  const people: ActorSummary[] = [];
  for (const [id, person] of Object.entries(credits.actors)) {
    const ids = Object.keys(person.works ?? {});
    const listed = ids.filter((key) => catalog.has(key) && Object.keys(catalog.get(key)!.ranks ?? {}).length > 0);
    const heat = listed.reduce((sum, key) => sum + (catalog.get(key)?.heat ?? 0), 0);
    const profile = profiles[id] ?? profiles[id.replace(/^hg-/, "")] ?? profiles[`hg-${id}`];
    people.push({
      id,
      name: person.name,
      labels: person.labels ?? profile?.labels ?? [],
      portrait: portraitSrc(person.portrait),
      listed: listed.length,
      works: ids.length,
      heat,
      rank: null,
      description: profile?.description ?? person.description ?? null,
    });
  }
  people.sort((a, b) => b.heat - a.heat || b.listed - a.listed || a.name.localeCompare(b.name, "zh"));
  let lastHeat: number | null = null;
  let rank: number | null = null;
  people.filter((p) => p.listed && p.heat > 0).forEach((p, index) => {
    if (p.heat !== lastHeat) { rank = index + 1; lastHeat = p.heat; }
    p.rank = rank;
  });
  return people;
}

export function loadActor(id: string): LoadResult<ActorDetail> {
  const list = rankActors();
  const summary = list.find((p) => p.id === id);
  const credits = loadCredits();
  const person = credits.actors[id];
  if (!summary || !person) return missing(`assets/credits.js`, "没有这位演员的快照档案");
  const catalog = new Map(loadCatalog().map((d) => [d.id, d]));
  const profiles = loadProfiles();
  const profile = profiles[id] ?? profiles[id.replace(/^hg-/, "")];
  const roles = Object.entries(person.works ?? {}).map(([dramaId, role]) => {
    const d = catalog.get(dramaId);
    return {
      id: dramaId,
      title: d?.title ?? dramaId,
      heat: d?.heat,
      first_visible: null as string | null,
      episodes: null as number | null,
      tags: d?.tags ?? [],
      roles: Array.isArray(role) ? role.filter((r): r is string => typeof r === "string") : [],
      listed: Object.keys(d?.ranks ?? {}).length > 0,
    };
  }).sort((a, b) => (b.heat ?? 0) - (a.heat ?? 0));
  const official = (person.officialWorks ?? []).flatMap((w) => w.title && w.url ? [{ title: w.title, url: w.url }] : []);
  return ok({
    ...summary,
    description: profile?.description ?? summary.description,
    profile_url: person.profile_url ?? profile?.profile_url ?? null,
    official_works: official,
    roles,
  }, "assets/credits.js");
}


export function realDramaSynopsis(value?: string | null): string | null {
  const text = value?.replace(/\s+/g, " ").trim() ?? "";
  if (!text || text === "STORY" || text === "本剧暂无公开简介。" || text === "暂无简介") return null;
  return text;
}

export function dramaHasSubstance(detail: Pick<DramaDetail, "credits"> & { meta: Pick<DramaDetail["meta"], "synopsis"> }): boolean {
  return Boolean(realDramaSynopsis(detail.meta.synopsis) || (detail.credits?.length ?? 0) > 0);
}

export function loadDrama(id: string): LoadResult<DramaDetail> {
  const rel = `data/hongguo/dramas/${id}.json`;
  const raw = asRecord(readJson(rel));
  if (!raw) {
    const listed = loadCatalog().find((d) => d.id === id);
    if (!listed) return missing(rel, "快照里没有这部剧的条目");
    return ok({
      id: listed.id,
      title: listed.title,
      url: null,
      watch_url: null,
      kind: null,
      meta: { tags: listed.tags, last_seen: listed.last_seen ?? null, cover: localPoster(listed.id) },
      best_ranks: listed.best ?? {},
      ranks: listed.ranks ?? {},
      metrics: { heat: listed.heat ?? null, fav: null, like: null, rating: null },
      latest: {},
      points: [],
      credits: [],
      related: [],
    }, "data/hongguo/dramas.json");
  }
  const metaRaw = asRecord(raw.meta) ?? {};
  const best: Record<string, number> = {};
  const bestRaw = asRecord(raw.best_ranks);
  if (bestRaw) for (const [k, v] of Object.entries(bestRaw)) {
    const n = asNum(v);
    if (n != null) best[k] = n;
  }
  const points = asArr(raw.points).flatMap((p) => { const o = asRecord(p); return o ? [o] : []; });
  const lastPoint = [...points].reverse().find((p) => asNum(p.heat) != null) ?? points.at(-1) ?? {};
  const latest = asRecord(raw.latest) ?? {};
  const latestRanks = asRecord(latest.ranks) ?? {};
  const ranks: Record<string, number> = {};
  for (const [k, v] of Object.entries(latestRanks)) {
    const n = asNum(v);
    if (n != null) ranks[k] = n;
  }
  const cover = localPoster(asStr(raw.id) || id, asStr(metaRaw.cover));
  const watch = officialWatchUrl(asStr(raw.id) || id, asStr(metaRaw.watch_url));
  const tags = asArr(metaRaw.tags).filter((t): t is string => typeof t === "string");
  const credits = dramaCredits(id, asArr(metaRaw.credits));
  return ok({
    id: asStr(raw.id) || id,
    title: asStr(raw.title) || id,
    url: asStr(raw.url),
    watch_url: watch,
    kind: asStr(latest.kind),
    meta: {
      tags,
      detail_tags: asArr(metaRaw.detail_tags).filter((t): t is string => typeof t === "string"),
      synopsis: asStr(metaRaw.synopsis),
      cover,
      first_visible: asStr(metaRaw.first_visible),
      episodes: asNum(metaRaw.episodes),
      first_seen: asStr(metaRaw.first_seen),
      last_seen: asStr(metaRaw.last_seen),
    },
    best_ranks: best,
    ranks,
    metrics: {
      heat: asNum(lastPoint.heat) ?? asNum((loadCatalog().find((d) => d.id === id) ?? {}).heat),
      fav: asNum(lastPoint.fav),
      like: asNum(lastPoint.like),
      rating: asNum(lastPoint.rating),
    },
    latest,
    points,
    credits,
    related: relatedDramas(id, tags, credits.map((c) => c.id)),
  }, rel);
}

function dramaCredits(dramaId: string, raw: unknown[]): DramaCredit[] {
  const people = loadCredits().actors;
  const out: DramaCredit[] = [];
  for (const item of raw) {
    const o = asRecord(item);
    if (!o) continue;
    const id = asStr(o.id);
    const name = asStr(o.name);
    if (!id || !name) continue;
    const credit = people[`hg-${id}`] ?? people[id];
    out.push({
      id: credit ? (Object.keys(people).find((k) => people[k] === credit) ?? `hg-${id}`) : `hg-${id}`,
      name,
      role: asStr(o.role),
      portrait: portraitSrc(credit?.portrait) ?? (asStr(o.avatar) && !asStr(o.avatar)!.includes("x-signature=") ? asStr(o.avatar) : null),
    });
  }
  if (out.length) return out;
  // Fallback: credits.js roles for this title.
  const byTitle = loadCredits().byTitle[dramaId] ?? [];
  for (const key of byTitle) {
    const person = people[key];
    if (!person) continue;
    const roles = person.works?.[dramaId] ?? [];
    out.push({ id: key, name: person.name, role: roles[0] ?? null, portrait: portraitSrc(person.portrait) });
  }
  return out;
}

function relatedDramas(id: string, tags: string[], creditIds: string[]): DramaRelated[] {
  const catalog = loadCatalog();
  const byTitle = loadCredits().byTitle;
  const creditSet = new Set(creditIds);
  const scored = catalog.filter((d) => d.id !== id).map((d) => {
    const shared = (byTitle[d.id] ?? []).filter((k) => creditSet.has(k)).length;
    const common = d.tags.filter((tag) => tags.includes(tag)).length;
    return { d, shared, common };
  }).filter((r) => r.shared || r.common >= 2)
    .sort((a, b) => b.shared - a.shared || b.common - a.common || (b.d.heat ?? 0) - (a.d.heat ?? 0))
    .slice(0, 4);
  return scored.map((r) => ({
    id: r.d.id,
    title: r.d.title,
    reason: r.shared ? "cast" as const : "tag" as const,
    poster: localPoster(r.d.id),
  }));
}

export function loadLifecycle(): LoadResult<Record<string, unknown>> {
  const raw = asRecord(readJson("data/hongguo/lifecycle.json"));
  if (!raw) return missing("data/hongguo/lifecycle.json", "没有内容结构快照");
  return ok(raw, "data/hongguo/lifecycle.json");
}

export function loadExports(): LoadResult<{ date: string | null; files: Array<{ path: string; label: string; desc?: string; rows?: number; href: string }> }> {
  const raw = asRecord(readJson("data/hongguo/exports.json"));
  if (!raw) return missing("data/hongguo/exports.json", "没有下载目录快照");
  const files = asArr(raw.files).flatMap((f) => {
    const o = asRecord(f);
    const p = o ? asStr(o.path) : null;
    const label = o ? asStr(o.label) : null;
    if (!o || !p || !label) return [];
    const href = p.startsWith("/") ? p : `/boards-app/${p.replace(/^\/+/, "")}`;
    return [{ path: p, label, desc: asStr(o.desc) ?? undefined, rows: asNum(o.rows) ?? undefined, href }];
  });
  return ok({ date: asStr(raw.date), files }, "data/hongguo/exports.json");
}

function issueTitle(markdown: string, fallback: string): string {
  const line = markdown.split(/\r?\n/).find((l) => l.trim());
  return line ? line.replace(/^#+\s*/, "").trim() || fallback : fallback;
}

function issueKind(slug: string, type?: string | null): JournalKind {
  if (type === "day" || type === "week" || type === "month") return type;
  if (slug.startsWith("week-")) return "week";
  if (slug.startsWith("day-")) return "day";
  if (slug.startsWith("month-")) return "month";
  return "other";
}

function periodLabel(kind: JournalKind, id: string, periodEnd?: string | null): string {
  if (kind === "day") return id;
  if (kind === "week") return periodEnd ? `${id} 至 ${periodEnd}` : id;
  if (kind === "month") return id.slice(0, 7);
  return id;
}

type RawIssue = Record<string, unknown> & { id?: string; type?: string };

let issuesCache: { at: number; items: RawIssue[] } | null = null;

function loadIssueIndex(): RawIssue[] {
  const now = Date.now();
  if (issuesCache && now - issuesCache.at < 60_000) return issuesCache.items;
  const file = path.join(ROOT, "journal/issues.js");
  if (!existsSync(file)) { issuesCache = { at: now, items: [] }; return []; }
  const text = readFileSync(file, "utf8");
  const json = text.replace(/^\s*window\.ISSUES\s*=\s*/, "").replace(/;\s*$/, "");
  try {
    const items = JSON.parse(json);
    const list = Array.isArray(items) ? items.filter((x): x is RawIssue => !!asRecord(x) && typeof asRecord(x)!.id === "string") : [];
    issuesCache = { at: now, items: list };
    return list;
  } catch {
    issuesCache = { at: now, items: [] };
    return [];
  }
}

function slugOf(raw: RawIssue): string {
  const type = asStr(raw.type) || "day";
  const id = asStr(raw.id) || "";
  return `${type}-${id}`;
}

export function listJournal(): JournalIssue[] {
  const indexed = loadIssueIndex();
  if (indexed.length) {
    return indexed.map((raw) => {
      const slug = slugOf(raw);
      const kind = issueKind(slug, asStr(raw.type));
      const headline = asStr(raw.headline);
      const deck = asStr(raw.deck);
      const start = asStr(raw.start);
      const end = asStr(raw.end);
      const date = start ?? (slug.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? null;
      const title = headline ? `短剧观察 · ${kind === "day" ? "日报" : kind === "week" ? "周报" : kind === "month" ? "月报" : "期刊"}｜${headline}` : issueTitle("", slug);
      return {
        slug, title, date, kind, excerpt: deck ?? "",
        headline, deck, start, end,
        expected: asNum(raw.expected) ?? undefined,
        days: asNum(raw.days) ?? undefined,
      };
    });
  }
  const dir = path.join(ROOT, "journal/issues");
  if (!existsSync(dir)) return [];
  const items: JournalIssue[] = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".md")).sort().reverse()) {
    const slug = name.replace(/\.md$/, "");
    const markdown = readFileSync(path.join(dir, name), "utf8");
    const kind = issueKind(slug);
    const date = (slug.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? null;
    const title = issueTitle(markdown, slug);
    const excerpt = markdown.replace(/^#+\s.*\n/, "").replace(/\s+/g, " ").trim().slice(0, 80);
    items.push({ slug, title, date, kind, excerpt });
  }
  return items;
}

export function loadJournal(slug: string): LoadResult<JournalBody> {
  const safe = slug.replace(/[^a-zA-Z0-9_-]/g, "");
  const rel = `journal/issues/${safe}.md`;
  const file = path.join(ROOT, rel);
  if (!safe || !existsSync(file)) return missing(rel, "没有这一期观察");
  const markdown = readFileSync(file, "utf8");
  const kind = issueKind(safe);
  const date = (safe.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? null;
  const indexed = loadIssueIndex();
  const raw = indexed.find((x) => slugOf(x) === safe) ?? null;
  const catalog = new Map(loadCatalog().map((d) => [d.id, d]));
  const list = listJournal();
  const same = list.filter((i) => i.kind === (raw ? issueKind(safe, asStr(raw.type)) : kind));
  const index = same.findIndex((i) => i.slug === safe);
  const next = index > 0 ? same[index - 1] : null; // newer
  const prev = index >= 0 && index < same.length - 1 ? same[index + 1] : null; // older
  const picks: JournalPick[] = asArr(raw?.picks).flatMap((p) => {
    const o = asRecord(p);
    const id = o ? asStr(o.id) : null;
    if (!o || !id) return [];
    const d = catalog.get(id);
    return [{
      id,
      title: d?.title ?? id,
      heading: asStr(o.heading),
      episodes: undefined,
      tags: d?.tags ?? [],
      plot: asStr(o.plot) ?? "",
      highlight: asStr(o.highlight) ?? "",
      reason: asStr(o.reason) ?? "",
      verdict: asStr(o.verdict) ?? "",
      synopsis: null,
    }];
  });
  // Fill synopsis and episodes from per-drama files when a pick exists, without inventing text.
  for (const pick of picks) {
    const detail = loadDrama(pick.id);
    if (detail.ok) {
      pick.synopsis = detail.data.meta.synopsis ?? null;
      pick.episodes = detail.data.meta.episodes ?? null;
      if (!pick.tags.length) pick.tags = detail.data.meta.tags;
    }
  }
  const ranking = asArr(raw?.ranking).flatMap((row) => {
    if (!Array.isArray(row) || row.length < 2) return [];
    const name = typeof row[0] === "string" ? row[0] : "";
    const value = typeof row[1] === "string" ? row[1] : String(row[1] ?? "");
    const id = typeof row[2] === "string" ? row[2] : "";
    return name ? [[name, value, id] as [string, string, string]] : [];
  });
  const genres = asArr(raw?.genres).flatMap((row) => {
    if (!Array.isArray(row) || row.length < 2) return [];
    const name = typeof row[0] === "string" ? row[0] : "";
    const share = asNum(row[1]);
    return name && share != null ? [[name, share] as [string, number]] : [];
  });
  const sections = asArr(raw?.sections).flatMap((row) => {
    if (!Array.isArray(row) || row.length < 2) return [];
    const h = typeof row[0] === "string" ? row[0] : "";
    const s = typeof row[1] === "string" ? row[1] : "";
    return h ? [[h, s] as [string, string]] : [];
  });
  const start = asStr(raw?.start) ?? date;
  const end = asStr(raw?.end) ?? start;
  const resolvedKind = raw ? issueKind(safe, asStr(raw.type)) : kind;
  const parsedBoards = resolvedKind === "day" ? loadParsedBoards() : null;
  const dayFacts = resolvedKind === "day"
    ? hongguoDayPage(parsedBoards?.ok ? parsedBoards.data : null, start)
    : null;
  const headline = asStr(raw?.headline);
  const title = headline
    ? `短剧观察 · ${kind === "day" ? "日报" : kind === "week" ? "周报" : kind === "month" ? "月报" : "期刊"}｜${headline}`
    : issueTitle(markdown, safe);
  const anchor = asStr(raw?.anchor);
  const periodEnd = asStr(raw?.periodEnd);
  return ok({
    slug: safe,
    title,
    date: start,
    kind: raw ? issueKind(safe, asStr(raw.type)) : kind,
    excerpt: asStr(raw?.deck) ?? "",
    headline,
    deck: asStr(raw?.deck),
    start,
    end,
    expected: asNum(raw?.expected) ?? undefined,
    days: asNum(raw?.days) ?? undefined,
    markdown,
    download: `/boards-app/${rel}`,
    poster: localPoster(anchor ?? picks[0]?.id ?? ""),
    period_label: periodLabel(raw ? issueKind(safe, asStr(raw.type)) : kind, asStr(raw?.id) ?? (start ?? safe), periodEnd),
    picks,
    sections,
    audience: asStr(raw?.audience),
    comparison: asStr(raw?.comparison),
    focus: asStr(raw?.focus),
    metric: asStr(raw?.metric),
    ranking,
    genres,
    titles: asNum(raw?.titles),
    prev_slug: prev?.slug ?? null,
    next_slug: next?.slug ?? null,
    dayFacts,
  }, rel);
}

function readDouyinStamp(): { date: string | null; fetchedAt: string | null } {
  const file = path.join(ROOT, "data/douyin/catalog.json");
  if (!existsSync(file)) return { date: null, fetchedAt: null };
  try {
    const catalog = JSON.parse(readFileSync(file, "utf8")) as { updated_at?: unknown };
    const updated = typeof catalog.updated_at === "string" ? catalog.updated_at : null;
    return { date: snapshotDay(updated), fetchedAt: updated };
  } catch {
    return { date: null, fetchedAt: null };
  }
}

function partnerCounts(kind: "hema" | "xifan"): { date: string | null; fetchedAt: string | null; columns: number | null; titles: number | null; genres: number | null } {
  const snap = kind === "hema" ? loadHemaCatalog() : loadXifanCatalog();
  if (!snap.ok) return { date: null, fetchedAt: null, columns: null, titles: null, genres: null };
  const fetchedAt = snap.data.fetchedAt || null;
  if (kind === "hema" && "columns" in snap.data && "books" in snap.data) {
    return {
      date: snapshotDay(fetchedAt),
      fetchedAt,
      columns: snap.data.columns.length,
      titles: Object.keys(snap.data.books).length,
      genres: null,
    };
  }
  if (kind === "xifan" && "genres" in snap.data && "shows" in snap.data) {
    return {
      date: snapshotDay(fetchedAt),
      fetchedAt,
      columns: null,
      titles: Object.keys(snap.data.shows).length,
      genres: snap.data.genres.length,
    };
  }
  return { date: snapshotDay(fetchedAt), fetchedAt, columns: null, titles: null, genres: null };
}

export function aboutPayload() {
  const status = editionStatus();
  const manifest = existsSync(path.join(ROOT, "data/manifest.json"));
  const liveRaw = readJson("data/hongguo/status.json");
  const live = liveRaw ? parseStatus(liveRaw) : null;
  const hema = partnerCounts("hema");
  const xifan = partnerCounts("xifan");
  const facts = describePlatforms({
    baseline: manifest && status.latestDate ? { date: status.latestDate, generatedAt: status.generatedAt, historyDays: status.historyDays } : null,
    hongguo: live ? {
      date: live.latest_date,
      fetchedAt: live.fetched_at,
      historyDays: live.history_days,
      boards: Object.values(live.boards).map((board) => ({ label: board.label, count: board.count ?? null, labelDate: board.label_date ?? null })),
    } : null,
    douyin: readDouyinStamp(),
    hema: { date: hema.date, fetchedAt: hema.fetchedAt, columns: hema.columns, titles: hema.titles },
    xifan: { date: xifan.date, fetchedAt: xifan.fetchedAt, genres: xifan.genres, titles: xifan.titles },
  });
  return {
    ok: true as const,
    fetchedAt: new Date().toISOString(),
    sourceUrl: snapshotPublicPath("SOURCE.txt"),
    status,
    attribution: EDITION_ATTRIBUTION,
    sourceNote: existsSync(path.join(ROOT, "SOURCE.txt")) ? readFileSync(path.join(ROOT, "SOURCE.txt"), "utf8") : null,
    baseline: facts.baseline,
    platforms: facts.platforms,
  };
}

export function loadParsedBoards() {
  const raw = readJson("data/hongguo/boards.json");
  const parsed = parseBoards(raw);
  if (!parsed) return missing("data/hongguo/boards.json", "没有官方榜快照");
  return ok(parsed, "data/hongguo/boards.json");
}
