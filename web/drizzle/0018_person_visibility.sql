-- US-013 (meeting, December 2026): a person decides which contacts are
-- public: showPhoto, showEmail, showPhone (new documents: all off). They
-- replace showContact. What the site showed until now stays shown: contacts
-- where showContact was on or never set (the old default), the photo as
-- before; showContact = false keeps e-mail and phone hidden. updated_at
-- moves, so a later import keeps these rows (as 0004).
UPDATE "content" SET "data" = ("data" - 'showContact') || jsonb_build_object(
  'showEmail', COALESCE(("data"->>'showContact')::boolean, true),
  'showPhone', COALESCE(("data"->>'showContact')::boolean, true),
  'showPhoto', true
), "updated_at" = now()
WHERE "type" = 'person' AND NOT ("data" ? 'showEmail');
