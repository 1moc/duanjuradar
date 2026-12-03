SELECT a.id, a.title, a.processing_state, an.relevance, an.category, an.score, an.selected,
       p.visibility, p.body_mode, p.syndicate
FROM articles a
LEFT JOIN analyses an ON an.article_id = a.id
LEFT JOIN publications p ON p.article_id = a.id
WHERE a.source_id = 'external-manual-verified-20261123'
ORDER BY a.published_at;

SELECT count(*) AS official_still_new
FROM articles a
JOIN sources s ON s.id = a.source_id
WHERE s.tier = 'T1' AND a.processing_state = 'new';
