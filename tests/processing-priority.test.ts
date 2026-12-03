import assert from "node:assert/strict";
import { test } from "node:test";
import { isHistorical, STALE_ON_DISCOVERY_MS } from "@aihot/backend/content/materials";
import { isPriorityEditorialTier, processingPriority } from "@aihot/backend/jobs/content";

test("live official analysis outranks live T2, which outranks historical official backlog", () => {
  assert.equal(isPriorityEditorialTier("T1"), true);
  assert.equal(isPriorityEditorialTier("T1_5"), true);
  assert.equal(isPriorityEditorialTier("T2"), false);
  assert.equal(isPriorityEditorialTier("T3"), false);
  assert.equal(isPriorityEditorialTier(null), false);

  const official = processingPriority({ historical: false, tier: "T1" });
  const core = processingPriority({ historical: false, tier: "T1_5" });
  const general = processingPriority({ historical: false, tier: "T2" });
  const historyOfficial = processingPriority({ historical: true, tier: "T1" });
  const historyCore = processingPriority({ historical: true, tier: "T1_5" });
  const historyGeneral = processingPriority({ historical: true, tier: "T2" });

  assert.ok(official > general, "official live analysis is served first");
  assert.equal(official, core);
  assert.ok(general > historyOfficial, "same-day live T2 industry work is not left behind historical official backlog");
  assert.equal(historyOfficial, historyCore);
  assert.ok(historyOfficial > historyGeneral, "historical official still outranks other historical work");
  assert.ok(general > historyGeneral, "non-official history still waits behind live work");
  assert.equal(processingPriority({ historical: false, tier: "T3" }), general);
  assert.equal(processingPriority({ historical: true, tier: "T3" }), historyGeneral);
});

test("first-import items newer than 48 hours are not historical and keep live priority", () => {
  const discovered = new Date("2026-11-23T11:26:00+08:00");
  const fresh = new Date("2026-11-22T08:33:02+08:00");
  const stale = new Date(discovered.getTime() - STALE_ON_DISCOVERY_MS - 1);
  assert.ok(discovered.getTime() - fresh.getTime() < STALE_ON_DISCOVERY_MS);
  assert.equal(isHistorical({ backfill: true, published_at: fresh, discovered_at: discovered }), false);
  assert.equal(isHistorical({ backfill: true, published_at: stale, discovered_at: discovered }), true);
  assert.equal(processingPriority({ historical: false, tier: "T2" }), 0);
  assert.equal(processingPriority({ historical: true, tier: "T1" }), -1);
});
