import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";
import { localPoster } from "./snapshot.ts";

export type HighlightCard = {
  kind: "conclusion" | "rising" | "watch";
  title: string;
  text: string;
  drama_id?: string;
  drama_title?: string;
  cover?: string | null;
};

export type Highlights = {
  data_date: string | null;
  written_at: string | null;
  method: "deterministic" | "model" | "editorial";
  source: string;
  cards: HighlightCard[];
};

type Insight = { date?: string | null; items: Array<{ kind?: string; text: string; id?: string | null }> };

const TITLES: Record<HighlightCard["kind"], string> = {
  conclusion: "主结论",
  rising: "上升信号",
  watch: "值得观察",
};

function filePath(): string {
  return path.join(REPO_ROOT, EDITION_PUBLIC_DIR, "editorial/highlights.json");
}

function pick(items: Insight["items"], kind: string): Insight["items"][number] | undefined {
  return items.find((it) => it.kind === kind);
}

/** Fact-only rewrite of upstream insights. Does not invent plot, trends, or causes. */
export function composeHighlights(insights: Insight, dataDate: string | null): Highlights {
  const items = insights.items ?? [];
  const top = pick(items, "top");
  const share = pick(items, "new_share");
  const climber = pick(items, "climber");
  const heat = pick(items, "heat");
  const tagUp = pick(items, "tag_up");
  const potential = pick(items, "potential");
  const fav = pick(items, "fav");
  const cards: HighlightCard[] = [];

  const conclusionParts = [top?.text, share?.text].filter((x): x is string => !!x);
  if (conclusionParts.length) {
    cards.push({
      kind: "conclusion",
      title: TITLES.conclusion,
      text: conclusionParts.join(" "),
      drama_id: top?.id ?? undefined,
      cover: top?.id ? localPoster(top.id) : null,
    });
  }
  const risingParts = [climber?.text, heat?.text, tagUp?.text].filter((x): x is string => !!x);
  if (risingParts.length) {
    cards.push({
      kind: "rising",
      title: TITLES.rising,
      text: risingParts.join(" "),
      drama_id: climber?.id ?? heat?.id ?? undefined,
      cover: (climber?.id || heat?.id) ? localPoster(climber?.id ?? heat?.id ?? "") : null,
    });
  }
  const watchParts = [potential?.text, fav?.text].filter((x): x is string => !!x);
  if (watchParts.length) {
    cards.push({
      kind: "watch",
      title: TITLES.watch,
      text: watchParts.join(" "),
      drama_id: potential?.id ?? fav?.id ?? undefined,
      cover: (potential?.id || fav?.id) ? localPoster(potential?.id ?? fav?.id ?? "") : null,
    });
  }
  return {
    data_date: dataDate ?? insights.date ?? null,
    written_at: null,
    method: "deterministic",
    source: "insights.json 事实条目（未调用模型，未补充未出现的情节或因果）",
    cards,
  };
}

export function highlightsFromJournal(dataDate: string | null): Highlights | null {
  if (!dataDate) return null;
  const file = path.join(REPO_ROOT, EDITION_PUBLIC_DIR, "journal/issues.js");
  if (!existsSync(file)) return null;
  try {
    const json = readFileSync(file, "utf8").replace(/^\s*window\.ISSUES\s*=\s*/, "").replace(/;\s*$/, "");
    const items = JSON.parse(json) as Array<Record<string, unknown>>;
    const issue = items.find((it) => it && it.type === "day" && it.id === dataDate);
    if (!issue) return null;
    const headline = String(issue.headline || "").trim();
    const deck = String(issue.deck || "").trim();
    const anchor = typeof issue.anchor === "string" ? issue.anchor : "";
    const sections = Array.isArray(issue.sections) ? issue.sections : [];
    const swap = sections.find((row) => Array.isArray(row) && row[0] === "谁在换位");
    const picks = Array.isArray(issue.picks) ? issue.picks : [];
    const pick = (picks[0] && typeof picks[0] === "object") ? picks[0] as Record<string, unknown> : null;
    const cards: HighlightCard[] = [];
    if (headline || deck) {
      cards.push({
        kind: "conclusion",
        title: "本期观察",
        text: [headline, deck].filter(Boolean).join("。"),
        drama_id: anchor || undefined,
        drama_title: undefined,
        cover: anchor ? localPoster(anchor) : null,
      });
    }
    if (Array.isArray(swap) && swap[1]) {
      const climberId = typeof issue.climber_id === "string" ? issue.climber_id : undefined;
      cards.push({
        kind: "rising",
        title: "谁在换位",
        text: String(swap[1]),
        drama_id: climberId,
        cover: climberId ? localPoster(climberId) : null,
      });
    }
    if (pick && (pick.verdict || pick.reason || pick.highlight)) {
      const pid = typeof pick.id === "string" ? pick.id : anchor;
      cards.push({
        kind: "watch",
        title: "一句话短评",
        text: String(pick.verdict || pick.highlight || pick.reason || ""),
        drama_id: pid || undefined,
        cover: pid ? localPoster(pid) : null,
      });
    }
    if (!cards.length) return null;
    const receiptsFile = path.join(REPO_ROOT, EDITION_PUBLIC_DIR, "journal/write-receipts.json");
    let method: Highlights["method"] = "editorial";
    let source = `摘自已发布的《短剧观察》日报 ${dataDate} 的标题、导语与短评，不是新的模型调用。`;
    if (existsSync(receiptsFile)) {
      try {
        const rec = JSON.parse(readFileSync(receiptsFile, "utf8")) as { results?: Array<{ slug?: string; ok?: boolean; receiptId?: number }> };
        const hit = (rec.results || []).find((r) => r.slug === `day-${dataDate}` && r.ok && r.receiptId);
        if (hit) {
          method = "model";
          source = `摘自本站按原期刊方法编写并校验通过的《短剧观察》日报 ${dataDate}（调用回执 ${hit.receiptId}）。`;
        }
      } catch { /* keep editorial */ }
    }
    return { data_date: dataDate, written_at: null, method, source, cards: cards.slice(0, 3) };
  } catch {
    return null;
  }
}

export function loadHighlights(dataDate: string | null, insights: Insight): Highlights {
  const file = filePath();
  if (existsSync(file)) {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as Highlights;
      if (raw && Array.isArray(raw.cards) && raw.cards.length && (!dataDate || !raw.data_date || raw.data_date === dataDate)) {
        return {
          ...raw,
          cards: raw.cards.map((c) => ({
            ...c,
            title: c.title || TITLES[c.kind] || c.kind,
            cover: c.drama_id ? localPoster(c.drama_id, c.cover) : c.cover ?? null,
          })),
        };
      }
    } catch {
      // fall through
    }
  }
  return highlightsFromJournal(dataDate) ?? composeHighlights(insights, dataDate);
}

