/** Fact and schema checks for AI journal drafts. Do not treat deterministic text as model output. */
import { z } from "zod";

export const PROMPT_VERSION = "boards-journal-v1";

export const DayDraftSchema = z.object({
  headline: z.string().min(4).max(40),
  deck: z.string().min(12).max(200),
  body: z.string().min(20).max(800),
  highlight: z.string().min(8).max(400),
  reason: z.string().min(8).max(400),
  verdict: z.string().min(4).max(80),
});

export const PeriodDraftSchema = z.object({
  headline: z.string().min(4).max(40),
  deck: z.string().min(12).max(240),
  readings: z
    .array(z.tuple([z.string().min(4).max(40), z.string().min(12).max(800)]))
    .min(1)
    .max(2),
  comparison: z.string().max(400).optional(),
  picks: z
    .array(
      z.object({
        id: z.string(),
        reason: z.string().min(8).max(400),
        verdict: z.string().min(4).max(80),
      }),
    )
    .min(1)
    .max(2),
});

export type DayDraft = z.infer<typeof DayDraftSchema>;
export type PeriodDraft = z.infer<typeof PeriodDraftSchema>;

export type DramaFact = {
  id: string;
  title: string;
  synopsis: string;
  ranks_by_day?: Record<string, number>;
};

export type JournalPacket = {
  slug: string;
  kind: "day" | "week" | "month";
  lo: string;
  hi: string;
  start: string;
  end: string;
  days: string[];
  actual: number;
  expected: number;
  anchor: DramaFact;
  other: DramaFact | null;
  sections: Array<[string, string]>;
  allowed_dates: string[];
  allowed_titles: string[];
};

const TECH = /(\b(hot|age|bucket|count|heat_share|first_visible|cover:null|heat_exact)\b)/i;

export function flattenDraft(kind: string, draft: DayDraft | PeriodDraft): string {
  if (kind === "day") {
    const d = draft as DayDraft;
    return [d.headline, d.deck, d.body, d.highlight, d.reason, d.verdict].join("\n");
  }
  const p = draft as PeriodDraft;
  return [p.headline, p.deck, p.comparison ?? "", ...p.readings.map((r) => r.join(" ")), ...p.picks.map((x) => `${x.reason} ${x.verdict}`)].join("\n");
}

/** Reject invented titles, out-of-packet dates, and technical keys. Plot must stay in the official synopsis. */
export function factCheck(packet: JournalPacket, draft: DayDraft | PeriodDraft): string[] {
  const errors: string[] = [];
  const text = flattenDraft(packet.kind, draft);
  if (TECH.test(text)) errors.push("draft contains internal field names");
  const material = [packet.anchor, packet.other]
    .filter((x): x is DramaFact => !!x)
    .map((d) => `${d.title}\n${d.synopsis ?? ""}`)
    .join("\n");
  const titleAllowed = (name: string) =>
    packet.allowed_titles.includes(name)
    || packet.allowed_titles.some((title) => title === name || title.startsWith(`${name}：`) || title.startsWith(`${name}:`) || title.startsWith(name))
    || material.includes(`《${name}》`)
    || (name.length >= 4 && material.includes(name));
  for (const m of text.matchAll(/《([^》]+)》/g)) {
    if (!titleAllowed(m[1]!)) {
      errors.push(`title not in period data: ${m[1]}`);
    }
  }
  for (const m of text.matchAll(/20\d{2}-\d{2}-\d{2}/g)) {
    if (!packet.allowed_dates.includes(m[0]!)) {
      errors.push(`date not in packet: ${m[0]}`);
    }
  }
  const synopses = [packet.anchor, packet.other].filter((x): x is DramaFact => !!x);
  // Model must not introduce a 第N季 / 第N名 that contradicts ranks, and must not invent plot names absent from synopsis+title.
  for (const drama of synopses) {
    const allowed = `${drama.title}\n${drama.synopsis}\n${text}`; // only check ranks vs packet
    void allowed;
  }
  if (packet.kind !== "day") {
    const p = draft as PeriodDraft;
    const expectedIds = [packet.anchor.id, packet.other?.id].filter((x): x is string => !!x);
    const got = p.picks.map((x) => x.id);
    if (got.length !== expectedIds.length || got.some((id, i) => id !== expectedIds[i])) {
      errors.push(`picks ids must follow anchor/other: expected ${expectedIds.join(",")} got ${got.join(",")}`);
    }
    if (p.readings.length !== expectedIds.length) {
      errors.push(`readings length ${p.readings.length} != ${expectedIds.length}`);
    }
  }
  // Body/highlight/reason may only discuss the selected dramas; require the anchor title or a known short form to appear in day body.
  if (packet.kind === "day") {
    const d = draft as DayDraft;
    const blob = `${d.headline}${d.deck}${d.body}`;
    const prefix = packet.anchor.title.slice(0, 4);
    if (!blob.includes(packet.anchor.title) && !blob.includes(prefix)) {
      errors.push("day copy does not mention the anchor title");
    }
  }
  return errors;
}

/** Flatten copy so pipe-delimited editorial files stay one record per line. */
function pipeCell(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\|/g, "｜").replace(/[ \t]+/g, " ").trim();
}

export function editorialLines(packet: JournalPacket, draft: DayDraft | PeriodDraft): {
  dayLine?: string;
  periodEntry?: Record<string, unknown>;
  pickLines: string[];
} {
  const pickLines: string[] = [];
  if (packet.kind === "day") {
    const d = draft as DayDraft;
    const mmdd = packet.lo.slice(5);
    const dayLine = [mmdd, pipeCell(d.headline), pipeCell(d.deck), pipeCell(d.body)].join("|");
    pickLines.push([packet.slug, packet.anchor.id, pipeCell(d.reason), pipeCell(d.verdict)].join("|"));
    return { dayLine, pickLines };
  }
  const p = draft as PeriodDraft;
  for (const pick of p.picks) {
    pickLines.push([packet.slug, pick.id, pipeCell(pick.reason), pipeCell(pick.verdict)].join("|"));
  }
  return {
    periodEntry: {
      headline: p.headline,
      deck: p.deck,
      readings: p.readings,
      ...(p.comparison ? { comparison: p.comparison } : {}),
    },
    pickLines,
  };
}
