/**
 * Deterministic 精选 eligibility recompute after the unified inclusive-60 threshold.
 * Uses existing stored scores only. No model calls, no re-collect, no full re-analysis.
 * Default is dry-run. Pass --apply to update the latest analysis row and republish.
 *
 * Manual editorial_overrides.selected are left in place and honored by publishArticle.
 * Metadata-only, non-pass relevance, incomplete/refused scores, and EXCLUDE_MP stay out.
 */
import { closeDb, sql } from "@aihot/backend/db";
import { scoresSelect, selectionThreshold } from "@aihot/backend/editorial/analyze";
import { publishArticle } from "@aihot/backend/publication/publish";

const APPLY = process.argv.includes("--apply");

type Row = {
  analysis_id: number;
  article_id: string;
  relevance: string | null;
  score: number | null;
  selected: boolean;
  output: Record<string, unknown> | null;
  title: string;
  tier: string;
  selection_class: string | null;
  participation_mode: string;
  grouping_status: string | null;
  selection_adds_value: boolean | null;
  backfill: boolean;
  published_at: Date | null;
  pub_selected: boolean | null;
  selection_candidate: boolean | null;
  visibility: string | null;
  eligible: boolean | null;
  override_selected: boolean | null;
};

const latest = await sql<Row[]>`
  SELECT DISTINCT ON (art.id)
    an.id AS analysis_id,
    art.id AS article_id,
    an.relevance,
    an.score,
    an.selected,
    an.output,
    art.title,
    s.tier,
    s.selection_class,
    s.participation_mode,
    art.grouping_status,
    art.selection_adds_value,
    art.backfill,
    art.published_at,
    p.selected AS pub_selected,
    p.selection_candidate,
    p.visibility,
    p.eligible,
    CASE
      WHEN o.fields ? 'selected' AND jsonb_typeof(o.fields->'selected') = 'boolean'
      THEN (o.fields->>'selected')::boolean
      ELSE NULL
    END AS override_selected
  FROM articles art
  JOIN sources s ON s.id = art.source_id
  JOIN analyses an ON an.article_id = art.id
  LEFT JOIN publications p ON p.article_id = art.id
  LEFT JOIN editorial_overrides o ON o.article_id = art.id
  ORDER BY art.id, an.input_revision DESC, an.id DESC
`;

function scoreValues(output: Record<string, unknown> | null): number[] | null {
  const raw = output?.scores;
  if (!Array.isArray(raw) || raw.length !== 2) return null;
  if (!raw.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  return raw as number[];
}

function reasonOf(row: Row, nextSelected: boolean | null, newThreshold: number | null): string {
  if (row.override_selected === true) return "manual_selected_kept";
  if (row.override_selected === false) return "manual_unselected_kept";
  if (row.output?.writer === "metadata") return "metadata_only";
  if (row.relevance !== "pass") return `relevance_${row.relevance ?? "null"}`;
  if (row.output?.scoreRefused === true) return "score_refused";
  if (newThreshold === null) return "tier_not_scored";
  if (scoreValues(row.output) === null) return "scores_incomplete";
  if (!nextSelected) return "score_below_threshold";
  if (row.grouping_status !== "complete") return `grouping_${row.grouping_status ?? "null"}`;
  if (row.selection_adds_value === false) return "no_added_value";
  if (row.participation_mode !== "editorial") return `participation_${row.participation_mode}`;
  if (row.eligible === false) return "not_pool_eligible";
  return "qualifies";
}

const summary = {
  at: new Date().toISOString(),
  apply: APPLY,
  articlesWithAnalysis: latest.length,
  analysisSelectedBefore: 0,
  analysisSelectedAfter: 0,
  analysisFlippedToSelected: 0,
  analysisFlippedToUnselected: 0,
  analysisLeftUnchanged: 0,
  publicationSelectedBefore: 0,
  toRepublish: 0,
  reasons: {} as Record<string, number>,
  flips: [] as Array<Record<string, unknown>>,
};

const toUpdate: Array<{ row: Row; nextSelected: boolean; newThreshold: number | null; storedThreshold: number | null }> = [];

for (const row of latest) {
  if (row.selected) summary.analysisSelectedBefore += 1;
  if (row.pub_selected) summary.publicationSelectedBefore += 1;
  const values = scoreValues(row.output);
  const newThreshold = selectionThreshold({ tier: row.tier, selectionClass: row.selection_class });
  const storedThreshold = typeof row.output?.threshold === "number" ? (row.output.threshold as number) : null;
  const metadataOnly = row.output?.writer === "metadata";
  const refused = row.output?.scoreRefused === true;
  let nextSelected: boolean | null = null;
  if (values && newThreshold !== null && !refused) {
    nextSelected = row.relevance === "pass" && !metadataOnly && scoresSelect({
      model: String(row.output?.scoreModel ?? "stored"),
      threshold: newThreshold,
      values,
      receiptIds: [],
      reused: true,
      refused: false,
    });
  } else if (values === null && !refused) {
    // Incomplete scores: do not invent a decision or clear an existing one.
    nextSelected = row.selected;
  } else {
    nextSelected = false;
  }
  const reason = reasonOf(row, nextSelected, newThreshold);
  summary.reasons[reason] = (summary.reasons[reason] ?? 0) + 1;
  if (nextSelected) summary.analysisSelectedAfter += 1;
  const selectedChanged = nextSelected !== row.selected;
  const thresholdChanged = newThreshold !== storedThreshold && values !== null;
  if (selectedChanged || thresholdChanged) {
    toUpdate.push({ row, nextSelected: nextSelected!, newThreshold, storedThreshold });
  } else {
    summary.analysisLeftUnchanged += 1;
  }
  if (selectedChanged && nextSelected) {
    summary.analysisFlippedToSelected += 1;
    summary.flips.push({
      articleId: row.article_id,
      title: row.title,
      tier: row.tier,
      selectionClass: row.selection_class,
      score: row.score,
      values,
      oldThreshold: storedThreshold,
      newThreshold,
      analysisSelected: [row.selected, nextSelected],
      pubSelected: row.pub_selected,
      grouping: row.grouping_status,
      addsValue: row.selection_adds_value,
      override: row.override_selected,
      reason,
    });
  } else if (selectedChanged && !nextSelected) {
    summary.analysisFlippedToUnselected += 1;
    summary.flips.push({
      articleId: row.article_id,
      title: row.title,
      score: row.score,
      values,
      oldThreshold: storedThreshold,
      newThreshold,
      analysisSelected: [row.selected, nextSelected],
      override: row.override_selected,
      reason,
    });
  }
}

const republishIds = [...new Set(toUpdate.filter((x) => x.nextSelected !== x.row.selected || (x.nextSelected && x.row.pub_selected !== true && x.row.override_selected !== false)).map((x) => x.row.article_id))];
summary.toRepublish = republishIds.length;

if (APPLY) {
  for (const item of toUpdate) {
    const output = { ...(item.row.output ?? {}) };
    if (item.newThreshold !== null) output.threshold = item.newThreshold;
    const selected = item.nextSelected === true;
    const analysisId = Number(item.row.analysis_id);
    const thr = item.newThreshold;
    if (!Number.isFinite(analysisId)) throw new Error(`missing analysis_id for ${item.row.article_id}: ${JSON.stringify(item.row.analysis_id)}`);
    if (thr === null) {
      await sql`UPDATE analyses SET selected = ${selected} WHERE id = ${analysisId}`;
    } else {
      await sql`UPDATE analyses
        SET selected = ${selected},
            output = jsonb_set(coalesce(output, '{}'::jsonb), '{threshold}', to_jsonb(${thr}::int))
        WHERE id = ${analysisId}`;
    }
  }
  const publishResults: Array<Record<string, unknown>> = [];
  for (const id of republishIds) {
    const result = await publishArticle(id);
    publishResults.push({
      articleId: id,
      changed: result?.changed ?? null,
      selected: result?.selected ?? null,
      visibility: result?.visibility ?? null,
    });
  }
  const [after] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM publications
    WHERE visibility = 'public' AND selected AND visible_after <= now()`;
  console.log(JSON.stringify({ summary, published: publishResults.length, publicSelectedAfter: after?.n ?? null }, null, 2));
} else {
  console.log(JSON.stringify(summary, null, 2));
}

await closeDb();
