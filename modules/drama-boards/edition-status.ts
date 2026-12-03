// Web-safe edition metadata. Do not import @aihot/backend from this file.
import { readFileSync } from "node:fs";
import path from "node:path";

export const EDITION_PUBLIC_DIR = "apps/web/public/boards-app";

export type EditionStatus = {
  title: string;
  latestDate: string;
  firstDate: string | null;
  generatedAt: string | null;
  historyDays: number;
  sourceLabel: string | null;
};

const FALLBACK: EditionStatus = {
  title: "短剧雷达",
  latestDate: "2026-11-20",
  firstDate: null,
  generatedAt: null,
  historyDays: 0,
  sourceLabel: null,
};

export function editionStatus(root = process.cwd()): EditionStatus {
  try {
    const text = readFileSync(path.join(root, EDITION_PUBLIC_DIR, "data/manifest.json"), "utf8");
    const manifest = JSON.parse(text) as {
      title?: string;
      generated_at?: string;
      sources?: Array<{ label?: string; latest_date?: string; first_date?: string; history_days?: number }>;
    };
    const src = manifest.sources?.[0];
    return {
      title: manifest.title || FALLBACK.title,
      latestDate: src?.latest_date || FALLBACK.latestDate,
      firstDate: src?.first_date ?? null,
      generatedAt: manifest.generated_at ?? null,
      historyDays: src?.history_days ?? 0,
      sourceLabel: src?.label ?? null,
    };
  } catch {
    return FALLBACK;
  }
}
