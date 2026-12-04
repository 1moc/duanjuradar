import assert from "node:assert/strict";
import { test } from "node:test";
import { accumulationDays, formatVisitorCount } from "../app/lib/visitor-label.ts";

test("visitor counts stay integers under 1000 and use k or m with two decimals", () => {
  assert.equal(formatVisitorCount(0), "0");
  assert.equal(formatVisitorCount(999), "999");
  assert.equal(formatVisitorCount(1000), "1.00k");
  assert.equal(formatVisitorCount(1230), "1.23k");
  assert.equal(formatVisitorCount(1_000_000), "1.00m");
  assert.equal(formatVisitorCount(2_500_000), "2.50m");
  assert.equal(formatVisitorCount(999).includes("人"), false);
});

test("accumulation days are the Shanghai date difference and do not add the start day again", () => {
  assert.equal(accumulationDays("2026-11-23"), 0);
  assert.equal(accumulationDays("2026-12-04"), 11);
  assert.equal(accumulationDays("2026-12-05"), 12);
});
