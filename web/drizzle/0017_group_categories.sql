-- US-012 (meeting, December 2026): groups get a category (otroci | mladi |
-- odrasli | sveti | drugo). The groups set up by 0004 start in the obvious
-- one, by slug; anything else (and any group added later) is "drugo" until
-- the editor picks one. A group that already has a category keeps it. No
-- texts are written here: the parish sends those (PRD §5).
UPDATE "content" SET "data" = "data" || jsonb_build_object('category', v.category), "updated_at" = now()
FROM (VALUES
  ('ministranti', 'otroci'), ('otroski-pevski-zbor', 'otroci'), ('oratorij', 'otroci'), ('verouk', 'otroci'),
  ('mladinska-skupina', 'mladi'), ('mladinski-pevski-zbor', 'mladi'), ('oratorijski-animatorji', 'mladi'),
  ('zupnijski-pastoralni-svet', 'sveti'), ('zupnijski-gospodarski-svet', 'sveti'),
  ('zupnijska-karitas', 'odrasli'), ('molitvena-skupina', 'odrasli'), ('prva-zakonska-skupina', 'odrasli'),
  ('druga-zakonska-skupina', 'odrasli'), ('odrasli-pevski-zbor', 'odrasli'), ('bralci-bozje-besede', 'odrasli'),
  ('krasilci', 'odrasli'), ('pritrkovalci', 'odrasli')
) AS v(slug, category)
WHERE "content"."type" = 'parishGroup' AND "content"."slug" = v.slug AND NOT ("content"."data" ? 'category');
