-- US-008 (meeting, December 2026): the 9th-grade Verouk group meets in
-- "Pevska soba v župnišču". Done as the editor's engine action
-- catechesisGroup.update would: the row is updated and one history row
-- records it (before/after, camelCase like the Tracker), so it shows in
-- Zgodovina and the priest can undo it. A group named "9. razred" (not a
-- range like "7.–9. razred"); nothing happens when there is none or it is
-- already there.
WITH target AS (
  SELECT * FROM "catechesis_groups"
  WHERE "name" ~* '(^|\s)9\.\s*razred' AND "place" <> 'Pevska soba v župnišču'
),
updated AS (
  UPDATE "catechesis_groups" g SET "place" = 'Pevska soba v župnišču'
  FROM target t WHERE g."id" = t."id"
  RETURNING g.*
)
INSERT INTO "history" ("user_id", "section", "action", "label", "note", "changes", "created_at")
SELECT NULL, 'verouk', 'catechesisGroup.update',
  'Verouk ' || u."name" || ': prostor Pevska soba v župnišču',
  'Sklep sestanka z župnijo, december 2026',
  jsonb_build_array(jsonb_build_object(
    'table', 'catechesis_groups', 'id', u."id",
    'before', jsonb_build_object('id', t."id", 'name', t."name", 'weekday', t."weekday", 'time', t."time"::text, 'place', t."place", 'kids', t."kids", 'position', t."position"),
    'after', jsonb_build_object('id', u."id", 'name', u."name", 'weekday', u."weekday", 'time', u."time"::text, 'place', u."place", 'kids', u."kids", 'position', u."position")
  )),
  now()
FROM updated u JOIN target t ON t."id" = u."id";
