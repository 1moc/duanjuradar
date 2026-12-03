/**
 * Read-only: print baseline vs settings override vs effectiveBudgetFrom (same helper as checkBudget).
 * No model calls. Safe to run inside api or worker.
 */
import { sql, closeDb } from "../packages/backend/src/db.ts";
import { budgetOverrideKey, effectiveBudgetFrom } from "../packages/backend/src/providers/receipts.ts";

const who = process.env.HOSTNAME ?? "container";
const now = Date.now();
const rows = [];
const budgets = await sql`SELECT service, per_minute, per_hour, per_day FROM budgets ORDER BY service`;
for (const b of budgets) {
  const [overrideRow] = await sql`SELECT value, updated_at FROM settings WHERE key = ${budgetOverrideKey(b.service)}`;
  const value = (overrideRow?.value ?? null) as { expiresAt?: string } | null;
  const effective = effectiveBudgetFrom(b, value, now);
  rows.push({
    container: who,
    service: b.service,
    baseline: { per_minute: b.per_minute, per_hour: b.per_hour, per_day: b.per_day },
    expiresAt: value?.expiresAt ?? null,
    overrideLive: Boolean(value?.expiresAt && Date.parse(value.expiresAt) > now),
    effective,
  });
}
console.log(JSON.stringify({ at: new Date(now).toISOString(), container: who, rows }, null, 2));
await closeDb();
