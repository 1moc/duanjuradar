/** Sidebar visitor count: integers under 1000, otherwise k / m with two decimal places. No 人 suffix. */
export function formatVisitorCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1000) return String(Math.round(n));
  if (n < 1_000_000) return `${(n / 1000).toFixed(2)}k`;
  return `${(n / 1_000_000).toFixed(2)}m`;
}

/** First day the site's own reading stats were kept, Asia/Shanghai. The sidebar shows the date difference, not an inclusive +1. */
export const STATS_START_DAY = "2026-11-23";

export function accumulationDays(today: string, start = STATS_START_DAY): number {
  const a = parseDay(start);
  const b = parseDay(today);
  if (!a || !b) return 0;
  const diff = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  return diff > 0 ? diff : 0;
}

function parseDay(value: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}
