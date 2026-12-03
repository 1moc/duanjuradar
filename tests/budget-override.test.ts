import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import {
  ANALYSIS_UNLIMITED_UNTIL,
  BudgetExceededError,
  budgetOverrideKey,
  effectiveBudgetFrom,
  paidRequest,
} from "@aihot/backend/providers/receipts";
import { tag } from "./setup.ts";

after(async () => {
  await closeDb();
});

test("a budget override is ignored once expiresAt has passed, and null windows mean no business cap", () => {
  const baseline = { per_minute: 5, per_hour: 20, per_day: 200 };
  const live = effectiveBudgetFrom(baseline, { expiresAt: "2099-01-01T00:00:00.000Z", perMinute: null, perHour: null, perDay: null });
  assert.deepEqual(live, { per_minute: null, per_hour: null, per_day: null });
  const expired = effectiveBudgetFrom(baseline, { expiresAt: "2020-01-01T00:00:00.000Z", perMinute: null, perHour: null, perDay: null });
  assert.deepEqual(expired, baseline);
  const none = effectiveBudgetFrom(baseline, null);
  assert.deepEqual(none, baseline);
  const clock = Date.parse(ANALYSIS_UNLIMITED_UNTIL);
  const atExpiry = effectiveBudgetFrom(baseline, { expiresAt: ANALYSIS_UNLIMITED_UNTIL, perMinute: null }, clock);
  assert.deepEqual(atExpiry, baseline, "expiry is exclusive: at the instant it ends, the baseline is back");
  const before = effectiveBudgetFrom(baseline, { expiresAt: ANALYSIS_UNLIMITED_UNTIL, perMinute: null, perHour: null, perDay: null }, clock - 1);
  assert.equal(before!.per_minute, null);
  assert.equal(Date.parse(ANALYSIS_UNLIMITED_UNTIL), Date.parse("2026-11-23T16:00:00.000Z"));
});

test("a live override lifts minute, hour and day caps until it expires; other services stay on their baseline", async () => {
  const service = `override-lift-${tag()}`;
  const other = `override-other-${tag()}`;
  await sql`INSERT INTO budgets (service, per_minute, per_hour, per_day) VALUES (${service}, 1, 1, 1), (${other}, 1, 1, 1)`;
  await sql`
    INSERT INTO settings (key, value, updated_by)
    VALUES (${budgetOverrideKey(service)}, ${sql.json({ expiresAt: "2099-01-01T00:00:00.000Z", perMinute: null, perHour: null, perDay: null, reason: "test" })}, 'test')
  `;
  let sent = 0;
  const send = async () => { sent += 1; return { response: { ok: true } }; };
  await paidRequest({ service, purpose: "invariant_test", identity: "a" }, send);
  await paidRequest({ service, purpose: "invariant_test", identity: "b" }, send);
  assert.equal(sent, 2, "lifted windows allow more than the baseline 1/1/1");

  const first = await paidRequest({ service: other, purpose: "invariant_test", identity: "x" }, send);
  await assert.rejects(paidRequest({ service: other, purpose: "invariant_test", identity: "y" }, send), BudgetExceededError);
  assert.ok(first.receiptId);
  assert.equal(sent, 3);
});

test("an expired override does not lift the baseline, even if its caps are still stored", async () => {
  const service = `override-expired-${tag()}`;
  await sql`INSERT INTO budgets (service, per_minute, per_hour, per_day) VALUES (${service}, 1, 100, 100)`;
  await sql`
    INSERT INTO settings (key, value, updated_by)
    VALUES (${budgetOverrideKey(service)}, ${sql.json({ expiresAt: "2020-01-01T00:00:00.000Z", perMinute: null, perHour: null, perDay: null })}, 'test')
  `;
  let sent = 0;
  const send = async () => { sent += 1; return { response: { ok: true } }; };
  await paidRequest({ service, purpose: "invariant_test", identity: "first" }, send);
  await assert.rejects(paidRequest({ service, purpose: "invariant_test", identity: "second" }, send), BudgetExceededError);
  assert.equal(sent, 1);
});
