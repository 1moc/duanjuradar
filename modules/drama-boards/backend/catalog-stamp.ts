// Read only the timestamp at the start of a catalog file.
// The same mtime and size are not read again. A newer file that does not contain
// a timestamp keeps the last date already read, so a failed read cannot roll the date backward.
import { closeSync, existsSync, fstatSync, openSync, readSync } from "node:fs";
import { snapshotDay } from "../geo-facts.ts";

const HEAD_BYTES = 2048;

export type CatalogStamp = {
  date: string | null;
  fetchedAt: string | null;
  cached: boolean;
  bytes: number;
};

type Entry = { mtimeMs: number; size: number; date: string | null; fetchedAt: string | null };

const cache = new Map<string, Entry>();
const totals = { reads: 0, bytes: 0, hits: 0 };

export function catalogStampTotals(): { reads: number; bytes: number; hits: number } {
  return { ...totals };
}

export function resetCatalogStamps(): void {
  cache.clear();
  totals.reads = 0;
  totals.bytes = 0;
  totals.hits = 0;
}

export function readCatalogStamp(file: string, key: "fetchedAt" | "updated_at"): CatalogStamp {
  if (!existsSync(file)) return { date: null, fetchedAt: null, cached: false, bytes: 0 };
  const fd = openSync(file, "r");
  let mtimeMs = 0;
  let size = 0;
  try {
    const st = fstatSync(fd);
    mtimeMs = st.mtimeMs;
    size = st.size;
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === mtimeMs && hit.size === size) {
      totals.hits += 1;
      return { date: hit.date, fetchedAt: hit.fetchedAt, cached: true, bytes: 0 };
    }
    const buf = Buffer.alloc(Math.min(HEAD_BYTES, Math.max(size, 1)));
    const n = readSync(fd, buf, 0, buf.length, 0);
    totals.reads += 1;
    totals.bytes += n;
    const head = buf.subarray(0, n).toString("utf8");
    const matched = new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`).exec(head);
    const fetchedAt = matched?.[1] ?? null;
    const date = snapshotDay(fetchedAt);
    const previous = hit;
    if (!date && previous?.date) {
      cache.set(file, { mtimeMs, size, date: previous.date, fetchedAt: previous.fetchedAt });
      return { date: previous.date, fetchedAt: previous.fetchedAt, cached: false, bytes: n };
    }
    cache.set(file, { mtimeMs, size, date, fetchedAt });
    return { date, fetchedAt, cached: false, bytes: n };
  } finally {
    closeSync(fd);
  }
}
