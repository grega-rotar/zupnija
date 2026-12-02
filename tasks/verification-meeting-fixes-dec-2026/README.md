# Verification: changes after the parish meeting (December 2026)

PRD: `tasks/prd-meeting-fixes-dec-2026.md` · Spec: `specs/features/site/meeting-fixes-dec-2026.md` · Branch `meeting-fixes` · 2026-12-02

## Suite gates (in `web/`)

| Gate | Result |
|---|---|
| `npm test` (full, once at the end) | 60 files, **576 passed**, 0 failed |
| `npm run typecheck` | clean |
| `npm run lint` | 0 errors (2 older warnings in `auth-client.ts` and `dogodki/actions.test.ts`, untouched) |
| `npm run build` | passes; `/koledar`, `/obvestila/nastavitve` and the editor's `/sporocila` are built |
| `lib/mcp/mcp.test.ts` | 22 passed, including the `ACTION_DESCRIPTIONS` completeness check |
| Migrations 0000–0021 | applied cleanly with `scripts/migrate.mjs` on an empty database |

Test clock: `TEST_NOW` pinned per test to 2026-12-02T10:00+01:00 (or the date a criterion names).

## Per change: the tests that prove it

| Change | Tests |
|---|---|
| 1 Name | `lib/site/name.test.ts`: no source says the phrase; title, `og:site_name`, JSON-LD and the sender of the confirmation, newsletter and form mails end with "Župnija Pirniče"; migration 0010 cleans stored content |
| 2 Bulletin go-live | `lib/bulletin/schedule.test.ts`: `lastSundayOfMonth` (2026-12 → 27, 2027-01 → 31, 2026-11 → 29); January published on 2 Dec gets 27 Dec 06:00, is hidden from `/oznanila`, its page and PDF; at 06:01 it is current, the newsletter is queued once and a second scheduler run queues nothing; "Objavi takoj" at publish and later (`bulletin.setGoLive`, history, undo, helper → pending); a past go-live goes live at once; a weekly bulletin goes live on publish; the editor label |
| 3 Saint and thought | `lib/liturgy/hozana.test.ts`, `lib/liturgy/day.test.tsx`: fixture day 2026-10-28; null fields render nothing; hozana down; /berila without the key |
| 4 Church on every Mass | `components/masses/MassList.test.tsx`: the 4 seeded Masses Wed–Sun each with a church; cancelled rows keep it |
| 5 UPN without address | `components/giving/UpnSlip.test.tsx`: "Ime plačnika", no address inputs; Ana Novak / 20,00 passes the UPN validator (length, checksum) |
| 6 Monthly and weekly | `lib/newsletter/newsletter.test.ts` (US-006 block): defaults (existing rows monthly), no box → "Izberite vsaj eno obvestilo.", weekly only, bulletin to 4 of 6, counts {3, 2, 1}, settings page and one-click per list, round trip, queued mails of a turned-off list dropped |
| 7 Weekly mail | `lib/newsletter/weekly.test.ts`: content and subject "Župnija Pirniče — teden 7.–13. 12. 2026"; Sunday 12:00 → 3 mails, second run 0; empty week logs `[tedenska] prazen teden`; same personal link |
| 8 Verouk | `lib/verouk/meeting.test.tsx`: 2 of 3 documents on /verouk and /dokumenti, none in search; "Vpis v verouk" → /verouk/vpis; migration 0014 and `catechesisGroup.update` (history, undo) |
| 9 Birma | `lib/sacraments/birma.test.ts`: default off hides tab, events, event page, search hits, the group; on shows them unchanged; history, undo, helper → pending |
| 10 /koledar | `lib/koledar/pastoral-year.test.ts`, `app/(site)/koledar/page.test.tsx`: 14 in 2026/27, `?leto=2025-26` 3, invalid → current, empty year text, badges, Advent filter 4, `calendar.setPdf` (history, undo), links, nav, footer, homepage Advent link |
| 11 O župniji | `app/(site)/zupnija/page.test.tsx`: section-by-section against `tasks/old-site-o-zupniji.md` (5 of 5 match, typographic fixes only), content from the page document, migration 0016 undoable, editable |
| 12 Groups | `lib/groups/category.test.tsx`: 3 and 2 on /zupnija, filter 2 of 9, `group.category`, members with roles, no "vsebina", migration 0017 |
| 13 People | `lib/ljudje/visibility.test.tsx`: data layer drops hidden fields; marija@example.com in no HTML of /zupnija, /zupnija/duhovniki, /kontakt, the group page; `person.visibility` and the form's switches in history; migration 0018 mapping |
| 14 Sv. Tomaž | `lib/mase/tomaz.test.tsx`: not offered; forged POST refused, nothing stored or mailed; no intention in any public list or the weekly mail; `intention.add` / `intentions.import` refuse; `church.acceptsIntentions`; the import skips with the warning |
| 15 Forms | `lib/forms/all-forms-mail.test.tsx`, `lib/forms/signup.test.tsx`: 6 forms → 6 mails, all to `contactFormRecipient`, 6 stored; fallback to the parish e-mail; no recipient → stored and the editor warns "Nastavite prejemnika sporočil"; honeypot holds |
| 16 Signups | `lib/forms/signup.test.tsx`: form fields; Ana Novak / 2 for Oratorij 2027 stored, mailed, 1 in the editor; closed and past-deadline → "Prijave so zaprte."; consent; group signups; `event.signup` history and approval |
| 17 MCP | `lib/mcp/mcp.test.ts` (US-017 block): every new action described and in `list_actions` with a schema; `get_overview.meeting`; `settings.birma` → history → `undo_last`, helper → `list_pending`; new fields in `list_content`/`get_content`; instructions; docs name every action |

## Browser end-to-end

Data: database `zupnija_meeting`, built like production: migrations, then the real content imported from Sanity with its images, then `npx tsx scripts/seed-meeting.ts` (seedParish, the data migrations in production's order and the PRD §10 data, `src/test/seed-meeting.ts`). Dev server with `TEST_NOW=2026-12-02T10:00:00+01:00`, `DEV_ACTOR=blaz` (editor), on :3200. Driven with Playwright Chromium (`browser-check.cjs`; the dev-browser skill's server does not start on this machine, so its bundled Playwright was used directly).

Result: **42/42 assertions passed**: DOM asserted, 0 console errors and only 2xx responses on every page checked (`browser-check-output.txt`). Happy path covered: no "Šmarno" and a church on every Mass row on `/`; subscribe weekly only; `/koledar` 14 events, Advent filter 4; sign up on Oratorij 2027; the signup in the editor (event panel and Sporočila); `/masni-nameni/prosnja` without sv. Tomaž; `/daruj` without address inputs.

Screenshots (WebP): `koledar-390`, `koledar-1440`, `zupnija-390`, `zupnija-1440`, `daruj-390`, `daruj-1440`, plus the editor's `admin-oznanila-1440` (the go-live label), `admin-sporocila-1440` and `admin-dogodek-1440`.

Visual parity: no prototype. "O župniji" was compared section by section with the old page instead (US-011 test: all 5 sections match).
