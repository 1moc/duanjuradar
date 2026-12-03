// Names, dates and grouping for 短剧观察 day, week and month issues.
// Dates come from the published index; this module does not invent missing periods.
import { monthDay, weekdayShort } from "@aihot/web/lib/format";

export type JournalKind = "day" | "week" | "month";

export type JournalIndexEntry = {
  slug: string;
  title: string;
  date: string | null;
  kind: string;
  excerpt: string;
  headline?: string | null;
  start?: string | null;
  end?: string | null;
};

export const JOURNAL_KINDS: JournalKind[] = ["day", "week", "month"];
export const EDITION_LABEL: Record<JournalKind, string> = { day: "日报", week: "周报", month: "月报" };

export function parseJournalKind(value: string | null | undefined): JournalKind | null {
  if (value === "day" || value === "week" || value === "month") return value;
  return null;
}

export function asJournalKind(value: string | null | undefined, fallback: JournalKind = "day"): JournalKind {
  return parseJournalKind(value) ?? fallback;
}

/** Calendar date used for grouping and marks: start, then date, then the date in the slug. */
export function issueDate(item: Pick<JournalIndexEntry, "slug" | "start" | "date">): string {
  return item.start ?? item.date ?? (item.slug.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? item.slug;
}

/** YYYY-MM for a month issue, preferring the slug/id month so a partial month stays in its named month. */
export function issueMonth(item: Pick<JournalIndexEntry, "slug" | "start" | "date" | "kind">): string {
  if (item.kind === "month") {
    const fromSlug = item.slug.match(/(\d{4}-\d{2})(?:-\d{2})?/);
    if (fromSlug) return fromSlug[1]!;
  }
  return issueDate(item).slice(0, 7);
}

export function issuePath(slug: string): string {
  return `/boards/journal/${encodeURIComponent(slug)}`;
}

export function issuesOfKind(index: JournalIndexEntry[], kind: JournalKind): JournalIndexEntry[] {
  return index.filter((i) => i.kind === kind);
}

/** Newest issue of this kind, or undefined when the index has none. */
export function latestIssue(index: JournalIndexEntry[], kind: JournalKind): JournalIndexEntry | undefined {
  return issuesOfKind(index, kind)[0];
}

/** Latest issue path, or the empty-kind query when that kind has no published issue. */
export function kindHref(index: JournalIndexEntry[], kind: JournalKind): string {
  const latest = latestIssue(index, kind);
  return latest ? issuePath(latest.slug) : `/boards/journal?type=${kind}`;
}

export function periodLabel(item: Pick<JournalIndexEntry, "slug" | "start" | "end" | "date">): string {
  if (item.start && item.end && item.start !== item.end) return `${item.start} 至 ${item.end}`;
  return item.start ?? item.date ?? item.slug;
}

export function listTitle(item: JournalIndexEntry): string {
  return item.headline || item.title;
}

export interface JournalArchiveGroup {
  id: string;
  label: string;
  entries: Array<JournalIndexEntry & { short: string }>;
}

/**
 * The archive column: days grouped by month, weeks by the month their start falls in ("第2周"),
 * months by year. Newest first, as the index comes. Only published issues are listed.
 */
export function journalArchiveGroups(kind: JournalKind, index: JournalIndexEntry[]): JournalArchiveGroup[] {
  const items = issuesOfKind(index, kind);
  const groups: JournalArchiveGroup[] = [];
  const push = (id: string, label: string, e: JournalIndexEntry & { short: string }) => {
    const g = groups[groups.length - 1];
    if (g && g.id === id) g.entries.push(e);
    else groups.push({ id, label, entries: [e] });
  };

  if (kind === "week") {
    const byMonth = new Map<string, string[]>();
    for (const e of items) {
      const m = issueDate(e).slice(0, 7);
      byMonth.set(m, [...(byMonth.get(m) ?? []), e.slug]);
    }
    const dateOf = (slug: string) => issueDate(items.find((i) => i.slug === slug) ?? { slug, start: null, date: null });
    for (const e of items) {
      const m = issueDate(e).slice(0, 7);
      const chronological = [...(byMonth.get(m) ?? [])].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
      const n = chronological.indexOf(e.slug) + 1;
      push(m, `${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`, { ...e, short: `第${n}周` });
    }
    return groups;
  }

  for (const e of items) {
    if (kind === "day") {
      const m = issueDate(e).slice(0, 7);
      push(m, `${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`, { ...e, short: `${Number(issueDate(e).slice(8, 10))} 日` });
    } else {
      const ym = issueMonth(e);
      push(ym.slice(0, 4), `${ym.slice(0, 4)} 年`, { ...e, short: `${Number(ym.slice(5, 7))} 月` });
    }
  }
  return groups;
}

/** An issue's mark in the archive column: a large number over a small word (a month's number stands alone). */
export function journalArchiveMark(kind: JournalKind, item: JournalIndexEntry, index: JournalIndexEntry[]): { big: string; small: string | null } {
  if (kind === "day") {
    const d = issueDate(item);
    return { big: d.slice(8, 10), small: weekdayShort(d) };
  }
  if (kind === "week") {
    const d = issueDate(item);
    const group = journalArchiveGroups("week", index).find((g) => g.entries.some((e) => e.slug === item.slug));
    const entry = group?.entries.find((e) => e.slug === item.slug);
    const n = (entry?.short.match(/\d+/) ?? [])[0] ?? "";
    return { big: n.padStart(2, "0"), small: `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))} 起` };
  }
  return { big: issueMonth(item).slice(5, 7), small: null };
}

/** Short chip label for the phone switcher: "今天", "11月23日", "11月第2周", "11 月". */
export function journalChipLabel(kind: JournalKind, item: JournalIndexEntry, index: JournalIndexEntry[], today: string): string {
  if (kind === "day") {
    const d = issueDate(item);
    return d === today ? "今天" : monthDay(d, Date.parse(`${today}T12:00:00+08:00`));
  }
  if (kind === "month") return `${Number(issueMonth(item).slice(5, 7))} 月`;
  const group = journalArchiveGroups("week", index).find((g) => g.entries.some((e) => e.slug === item.slug));
  const entry = group?.entries.find((e) => e.slug === item.slug);
  return group && entry ? `${Number(group.id.slice(5))}月${entry.short}` : periodLabel(item);
}

export function emptyKindTitle(kind: JournalKind): string {
  return `快照里还没有${EDITION_LABEL[kind]}`;
}
