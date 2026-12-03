SELECT a.title, p.visibility, p.eligible, p.selected, p.body_mode, p.syndicate, p.suppress_original, p.channel, p.url
FROM publications p
JOIN articles a ON a.id = p.article_id
WHERE a.source_id = 'external-manual-verified-20261123'
ORDER BY a.published_at;
