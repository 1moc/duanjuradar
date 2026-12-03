SELECT a.title,
       an.origin, an.relevance, an.title_zh, left(coalesce(an.summary_zh,''), 80) AS summary_zh,
       an.score, an.selected, an.category,
       left(regexp_replace(coalesce(an.output::text,''), '\s+', ' ', 'g'), 240) AS output_head
FROM articles a
LEFT JOIN analyses an ON an.article_id = a.id
WHERE a.source_id = 'external-manual-verified-20261123'
ORDER BY a.published_at;

SELECT a.title, r.service, r.step, r.status, r.cost_basis
FROM articles a
JOIN receipt_attempts r ON r.article_id = a.id
WHERE a.source_id = 'external-manual-verified-20261123'
ORDER BY a.published_at, r.started_at;
