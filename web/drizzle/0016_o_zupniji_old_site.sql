-- US-011 (meeting, December 2026): /zupnija ("O župniji") follows the
-- parish's old "about" page, pirnice.si/zupnija-pirnice (captured in
-- tasks/old-site-o-zupniji.md): the heading "Župnija Pirniče", its three
-- paragraphs in their order with the two church photos beside the second and
-- third, the priest's signature and "April 2016". Only typographic fixes
-- (»…«, …); "Zavrh pod Šmarno goro" is written "Zavrh" (US-001). The photos
-- are the church documents' own. The page stays an ordinary document of the
-- editor (Spletna stran → Strani → O župniji), and the change is one history
-- row (before/after as the Tracker writes them), so the priest can undo it.
WITH b AS (
  SELECT * FROM "content" WHERE "id" = 'page-o-zupniji' AND NOT ("data"->'sections' @> '[{"_key": "oz-1"}]')
),
c AS (
  UPDATE "content" SET
    "data" = ("content"."data" - 'intro') || jsonb_build_object('sections', ('[{"_key": "oz-1", "_type": "sectionRichText", "title": "Župnija Pirniče", "body": [{"_key": "oz1a", "_type": "block", "style": "normal", "markDefs": [], "children": [{"_key": "oz1as", "_type": "span", "marks": [], "text": "Po drugi svetovni vojni je gospodarski razvoj Medvod v naše kraje pripeljal veliko ljudi, ki so si v razvijajočih se tovarnah našli zaposlitev, v bližnjih krajih pa poiskali stanovanja. Mnogi so si v vaseh ob sotočju Sore in Save postavili hiše ali priskrbeli stanovanja v večstanovanjskih objektih. Prebivalstvo naših vasi se je množilo in v začetku osemdesetih let že preseglo število dva tisoč duš. Vodstvo župnije Smlednik je vse močneje čutilo, da pastoralnim potrebam, ki jih prinaša vse večje število prebivalcev na »oni« strani Brezovca, preprosto ne bo več kos: Nadškofijski ordinariat je obvestilo o nastalih razmerah in prosilo za ustanovitev nove župnije na območju vasi Verje, Zgornje Pirniče, Spodnje Pirniče, Vikrče in Zavrh. Ker je bila soseska Pirniče tudi v civilnopravnem oziru povsem samostojna – imela je svojo krajevno skupnost, popolno osemletko, trgovino … – se je nadškofija odločila za ustanovitev nove župnije: župnije Pirniče."}]}]}, {"_key": "oz-2", "_type": "sectionTextImage", "body": [{"_key": "oz2a", "_type": "block", "style": "normal", "markDefs": [], "children": [{"_key": "oz2as", "_type": "span", "marks": [], "text": "Ob ustanovitvi župnije Pirniče – na praznik Marije Vnebovzete leta 1985 – je imela ta dve cerkvi: cerkev sv. Križa v Spodnjih Pirničah in cerkev sv. Tomaža, apostola v Zgornjih Pirničah. Prostora za spodobno zakramentalno življenje – predvsem za obhajanje svete maše – ni bilo dovolj. Prvi župnik, g. Peter Slevec, se je zato lotil gradnje novega svetišča, nove cerkve, ki naj bi prevzela nalogo župnijskega središča in bila kot taka nekakšen izvir milosti za vse župnijsko občestvo. V rekordnem času je s pomočjo pridnih rok faranov in s prispevki mnogih pirniških družin zrasla cerkev Marije Vnebovzete. Obliko ji je dal arhitekt Jože Kregar, za izvedbo projekta pa je poskrbelo Splošno gradbeno podjetje Tehnik iz Škofje Loka."}]}], "imageSide": "right", "image": ' || COALESCE((SELECT "data"->>'image' FROM "content" WHERE "id" = 'church-marijino-vnebovzetje'), 'null') || '}, {"_key": "oz-3", "_type": "sectionTextImage", "body": [{"_key": "oz3a", "_type": "block", "style": "normal", "markDefs": [], "children": [{"_key": "oz3as", "_type": "span", "marks": [], "text": "Vse od ustanovitve je Župnija Pirniče živa župnija. Kot vsak živ organizem se je v prvih letih srečevala z »otroškimi boleznimi«, zdaj pa iz leta v leto bolj samozavestno in smelo sprejema svojo vlogo v življenju krajevne Cerkve in na svoj način postaja zrela in odgovorna krščanska skupnost. Svojim članom ponuja zavetje doma, vsem drugim pa roko sodelovanja, da skupaj gradimo srečnejšo prihodnost naših petero vasi."}]}, {"_key": "oz3b", "_type": "block", "style": "normal", "markDefs": [], "children": [{"_key": "oz3bs", "_type": "span", "marks": ["em"], "text": "Msgr. dr. Blaž Jezeršek, župnik"}]}, {"_key": "oz3c", "_type": "block", "style": "normal", "markDefs": [], "children": [{"_key": "oz3cs", "_type": "span", "marks": ["em"], "text": "April 2016"}]}], "imageSide": "left", "image": ' || COALESCE((SELECT "data"->>'image' FROM "content" WHERE "id" = 'church-sv-kriz'), 'null') || '}]')::jsonb),
    "updated_at" = date_trunc('milliseconds', now())
  FROM b WHERE "content"."id" = b."id"
  RETURNING "content".*
)
INSERT INTO "history" ("user_id", "section", "action", "label", "note", "changes", "created_at")
SELECT NULL, 'vsebina', 'content.save', 'Sprememba: O župniji', 'Besedilo s stare spletne strani (sklep sestanka z župnijo, december 2026)',
  jsonb_build_array(jsonb_build_object('table', 'content', 'id', c."id",
    'before', jsonb_build_object('id', b."id", 'type', b."type", 'slug', b."slug", 'data', b."data", 'published', b."published", 'sort', b."sort", 'createdBy', b."created_by",
      'createdAt', to_char(b."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'updatedAt', to_char(b."updated_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    'after', jsonb_build_object('id', c."id", 'type', c."type", 'slug', c."slug", 'data', c."data", 'published', c."published", 'sort', c."sort", 'createdBy', c."created_by",
      'createdAt', to_char(c."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'updatedAt', to_char(c."updated_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  )),
  now()
FROM c JOIN b ON b."id" = c."id";
