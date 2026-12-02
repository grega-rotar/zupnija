-- US-001 (meeting, December 2026): the parish is "Župnija Pirniče" only; the
-- phrase "pod Šmarno goro" goes from every website document. Plain text
-- replacements inside the stored JSON, so edited documents keep the rest of
-- their text. updated_at moves, so a later import keeps these rows (as 0004). The village "Zavrh pod Šmarno goro" is written "Zavrh".
UPDATE "content" SET "data" = replace(replace(replace(replace(replace(replace("data"::text,
  'Župnija Pirniče leži pod Šmarno goro in povezuje', 'Župnija Pirniče povezuje'),
  'Zavrh pod Šmarno goro', 'Zavrh'),
  'Naša skupnost pod Šmarno goro.', 'Naša župnijska skupnost.'),
  'župniji Pirniče pod Šmarno goro', 'župniji Pirniče'),
  'Župnija Pirniče pod Šmarno goro', 'Župnija Pirniče'),
  ' pod Šmarno goro', '')::jsonb,
  "updated_at" = now()
WHERE "data"::text LIKE '%pod Šmarno goro%';
