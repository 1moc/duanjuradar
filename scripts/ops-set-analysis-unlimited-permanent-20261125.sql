-- Permanent lift of llm/deepseek business caps on the long-term baseline.
-- Temporary settings.budget.override.* is expiry-based only and is NOT used as a fake-permanent
-- window (no far-future expiresAt). checkBudget already treats NULL caps as no business cap,
-- and has no cache, so this survives API/worker refresh and restart.
-- budgets.per_minute/hour/day were integer NOT NULL in 0001_core.sql; DROP NOT NULL is required
-- to store official caps-null on the baseline. Other services are not updated.
-- Receipts, costs, audit, dedup and advisory-lock concurrency are unchanged.
-- Expired t32u override rows are left in place (overrideLive remains false).

BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM budgets
      WHERE service IN ('llm', 'deepseek')
        AND per_minute = 5 AND per_hour = 20 AND per_day = 200) <> 2 THEN
    RAISE EXCEPTION 'llm/deepseek baseline is not the expected 5/20/200; aborting';
  END IF;
END $$;

ALTER TABLE budgets
  ALTER COLUMN per_minute DROP NOT NULL,
  ALTER COLUMN per_hour DROP NOT NULL,
  ALTER COLUMN per_day DROP NOT NULL;

UPDATE budgets
SET per_minute = NULL,
    per_hour = NULL,
    per_day = NULL,
    note = 't45u permanent unlimited model caps (null = no business cap); receipts/cost/audit unchanged',
    updated_at = now()
WHERE service IN ('llm', 'deepseek')
  AND per_minute = 5 AND per_hour = 20 AND per_day = 200;

DO $$
BEGIN
  IF (SELECT count(*) FROM budgets
      WHERE service IN ('llm', 'deepseek')
        AND per_minute IS NULL AND per_hour IS NULL AND per_day IS NULL) <> 2 THEN
    RAISE EXCEPTION 'llm/deepseek were not updated to null caps; aborting';
  END IF;
END $$;

INSERT INTO audit_log (actor, action, subject, reason, before, after)
VALUES
  ('ops-20261125-t45u', 'budget.update', 'budget:llm',
   't45u permanent unlimited model caps on baseline (null = no business cap)',
   jsonb_build_object('per_minute', 5, 'per_hour', 20, 'per_day', 200,
                      'note', 'Operator set a standing daily cap of 200 on 2026-11-23; minute 5 / hour 20 unchanged.'),
   jsonb_build_object('per_minute', NULL, 'per_hour', NULL, 'per_day', NULL,
                      'note', 't45u permanent unlimited model caps (null = no business cap); receipts/cost/audit unchanged')),
  ('ops-20261125-t45u', 'budget.update', 'budget:deepseek',
   't45u permanent unlimited model caps on baseline (null = no business cap)',
   jsonb_build_object('per_minute', 5, 'per_hour', 20, 'per_day', 200,
                      'note', 'Operator set a standing daily cap of 200 on 2026-11-23; minute 5 / hour 20 unchanged.'),
   jsonb_build_object('per_minute', NULL, 'per_hour', NULL, 'per_day', NULL,
                      'note', 't45u permanent unlimited model caps (null = no business cap); receipts/cost/audit unchanged'));

SELECT column_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'budgets'
  AND column_name IN ('per_minute', 'per_hour', 'per_day')
ORDER BY column_name;

SELECT service, per_minute, per_hour, per_day, note,
       updated_at AT TIME ZONE 'Asia/Shanghai' AS updated_bj
FROM budgets
ORDER BY service;

SELECT key, value, updated_by,
       updated_at AT TIME ZONE 'Asia/Shanghai' AS updated_bj
FROM settings
WHERE key LIKE 'budget.override.%'
ORDER BY key;

COMMIT;
