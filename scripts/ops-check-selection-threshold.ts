/**
 * Read-only: print this process's SELECTION config and scoresSelect 59/60/61 boundaries.
 * Uses the same selectionThreshold / scoresSelect as analyze + publish. No model calls.
 * Run inside api and worker to prove they read the same config.
 */
import { closeDb } from "../packages/backend/src/db.ts";
import { SCORE_CALLS, scoresSelect, selectionThreshold, shownScore } from "../packages/backend/src/editorial/analyze.ts";
import { SELECTION } from "../industry/selection.ts";

const who = process.env.HOSTNAME ?? "container";
const at = new Date().toISOString();
const pack = (values: number[], threshold: number) => ({
  model: "check",
  threshold,
  values,
  receiptIds: [] as number[],
  reused: true,
});

const thresholds = {
  T1: selectionThreshold({ tier: "T1" }),
  T1_5: selectionThreshold({ tier: "T1_5" }),
  T2: selectionThreshold({ tier: "T2" }),
  T1_general_media: selectionThreshold({ tier: "T1", selectionClass: "general_media" }),
  T2_entertainment_mix: selectionThreshold({ tier: "T2", selectionClass: "entertainment_mix" }),
  EXCLUDE_MP: selectionThreshold({ tier: "EXCLUDE_MP" }),
};
const t = thresholds.T1;
const boundaries = [ [59, 59], [59, 60], [60, 60], [59, 61], [61, 61] ].map(([a, b]) => {
  const scores = pack([a, b], t ?? 60);
  return { values: [a, b], sum: a + b, shown: shownScore(scores), selected: scoresSelect(scores) };
});

const out = {
  at,
  container: who,
  scoreCalls: SCORE_CALLS,
  config: { thresholds: SELECTION.thresholds, classes: SELECTION.classes, understandFloor: SELECTION.understandFloor, browseFloor: SELECTION.browseFloor },
  effective: thresholds,
  boundaries,
  ok:
    t === 60
    && Object.values(thresholds).every((v, i) => (i === 5 ? v === null : v === 60))
    && boundaries[0]!.selected === false
    && boundaries[1]!.selected === false
    && boundaries[2]!.selected === true
    && boundaries[3]!.selected === true
    && boundaries[4]!.selected === true,
};
console.log(JSON.stringify(out, null, 2));
await closeDb();
if (!out.ok) process.exit(1);
