DELETE FROM settings WHERE key IN ('budget.override.llm', 'budget.override.deepseek');
SELECT key FROM settings WHERE key LIKE 'budget.override.%';
