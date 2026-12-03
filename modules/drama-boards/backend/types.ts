/** Shapes we accept from the published Pages JSON, documented in upstream docs/DATA.md. */

export const BOARD_IDS = ["hot", "real", "ai", "comic"] as const;
export type BoardId = (typeof BOARD_IDS)[number];

export const DEFAULT_SOURCE = "hongguo";
export const DEFAULT_SOURCE_URL = "https://sentdz.github.io/drama-radar";

export interface SourceStatus {
  source: string;
  label: string;
  latest_date: string | null;
  fetched_at: string | null;
  generated_at: string | null;
  stale: boolean;
  first_date: string | null;
  history_days: number;
  boards: Record<string, { label: string; label_date?: string; count?: number }>;
  tracked?: number;
  requests?: number;
  error_count?: number;
}

export interface InsightItem { kind?: string; text: string; id?: string | null }

export interface BoardRow {
  id: string;
  rank: number;
  delta: number | null;
  badge: string | null;
  streak?: number;
  best?: number;
  days_on?: number;
  first_on?: string;
  title: string;
  tags: string[];
  status_tags?: string[];
  heat: number;
  fav?: number;
  like?: number;
  review_count?: number;
  age_days?: number;
  is_new?: boolean;
  episodes?: number;
  kind?: string;
}

export interface BoardSummary {
  count: number;
  total_heat?: number;
  new_entries?: number;
  back_entries?: number;
  dropped?: number;
  new_dramas?: number;
  median_age?: number;
  top_tags?: string[];
}

export interface BoardChart {
  id: string;
  label: string;
  date: string | null;
  prev_date: string | null;
  rows: BoardRow[];
  dropped: Array<{ id?: string; last_rank?: number; title: string }>;
  summary: BoardSummary;
}

export interface MoverItem {
  id: string;
  title: string;
  tags?: string[];
  heat?: number;
  fav?: number;
  rating?: number;
  age_days?: number;
  is_new?: boolean;
  ranks?: Record<string, number>;
  kind?: string;
  value?: number;
  board?: string;
  board_label?: string;
  rank?: number;
  reasons?: string[];
}

export interface MoverList { label: string; field?: string; unit?: string; desc?: string; items: MoverItem[] }

export interface PotentialItem extends MoverItem {
  score?: number;
  first_visible?: string;
  episodes?: number;
  reasons?: string[];
  new_on?: string[];
}

export interface TagStat {
  tag: string;
  count: number;
  count_share?: number;
  heat?: number;
  heat_share?: number;
  avg_rank?: number;
  momentum?: number;
  count_delta?: number;
  top?: Array<{ id: string; title: string }>;
}

export type LoadError = {
  ok: false;
  reason: "upstream_unavailable" | "invalid" | "not_found";
  message: string;
  fetchedAt: string;
  sourceUrl: string;
};

export type LoadOk<T> = { ok: true; fetchedAt: string; sourceUrl: string; staleCache?: boolean; data: T };
export type LoadResult<T> = LoadOk<T> | LoadError;
