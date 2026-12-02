# PRD: Changes after the parish meeting (December 2026)

Status: built (2026-12-02; evidence in `tasks/verification-meeting-fixes-dec-2026/README.md`) · Spec: `specs/features/site/meeting-fixes-dec-2026.md` · Design: no prototype (user skipped)

## 1. Introduction

At the meeting the parish asked for a list of changes to the site and the editor. They cover:
- the parish name;
- when the monthly bulletin goes live;
- daily liturgical content;
- Mass lists;
- the newsletter;
- verouk and birma;
- an annual calendar;
- the "O župniji" page, groups, councils and people;
- Cerkev sv. Tomaža for Mass intentions;
- where form submissions go.

The meeting notes were brief. Each item below was clarified with the developer, one question at a time. Every new piece of data and every new editor action must also be usable through the MCP connector (`web/src/lib/mcp/`, PR #29), because the parish will run the editor from an AI client too.

## 2. Goals

- The site calls the parish only **"Župnija Pirniče"**. The phrase "pod Šmarno goro" appears nowhere.
- Next month's bulletin goes live, and is e-mailed, on the **last Sunday of the month**.
- Readers can subscribe to **monthly and/or weekly** e-mails. The weekly one is sent every Sunday.
- Each Mass shown up to Sunday names its church.
- Verouk enrolment is **online only**, and birma shows only in the years it takes place.
- One `/koledar` page shows the whole pastoral year (1 September to 31 August) and links everything (events, PDF, Advent, oratorij).
- "O župniji" follows the old site's meaning, structure and text. Children's groups and councils (ŽGS, ŽPS …) appear on `/zupnija`.
- Every public form e-mails the parish inbox and is stored in admin.
- An MCP client can read and change everything this PRD adds.

## 3. User stories

Verification tags (stack: Next.js 16, Postgres, Vitest; no PHP):
- **`[unit]`**: a pure-function Vitest test.
- **`[db]`**: a Vitest test against the test Postgres (`npm test`, TEST_NOW pinned).
- **`[mcp]`**: a Vitest test that calls the MCP server in `lib/mcp/mcp.test.ts` style.
- **`[browser]`**: a dev-browser check on `npm run dev` with the seeded data from §10.

The clock is **TEST_NOW = 2026-12-02T10:00:00+01:00 (Wednesday)** unless a criterion says otherwise. The last Sunday of December 2026 is **2026-12-27**.

### US-001: The name is "Župnija Pirniče" only
**Description:** As the parish, I want the site to use only "Župnija Pirniče", with no "pod Šmarno goro" anywhere.

**Acceptance Criteria:**
- [unit] Searching `web/src` (except tests and fixtures) for `/pod Šmarno goro/i` returns 0 matches. `Footer.tsx:39` is removed.
- [db] The `<title>`, `og:site_name` and the sender name of every mail template (newsletter confirmation, newsletter, form receipt) equal or end with `Župnija Pirniče`.
- [browser] On `/`, `/zupnija` and `/kontakt`, `document.body.innerText` does not contain `Šmarno`, at widths of 390 and 1440 px.

**Verification:**
- New tests: `web/src/lib/site/name.test.ts`
- Regression risk: footer layout on `md` (the hidden span is removed).

### US-002: Next month's bulletin goes live on the last Sunday
**Description:** As the priest, I want to upload the next month's bulletin early. It should appear on the site, and go out to monthly subscribers, on the last Sunday of the current month.

**Acceptance Criteria:**
- [unit] `lastSundayOfMonth(2026, 12)` returns `2026-12-27`. `lastSundayOfMonth(2027, 1)` returns `2027-01-31`. `lastSundayOfMonth(2026, 11)` returns `2026-11-29`.
- [db] Publishing the January 2027 bulletin on 2026-12-02 stores `goLiveAt = 2026-12-27T06:00 Europe/Ljubljana`. Before that moment, `/oznanila` still shows December and `/oznanila/januar-2027` returns 404 to the public.
- [db] With TEST_NOW = 2026-12-27T06:01, `/oznanila` shows January 2027. The newsletter for it is queued exactly once, and a second scheduler run queues nothing (`newsletterQueuedAt` is set).
- [db] The editor can override the date with "Objavi takoj": `goLiveAt = now`, and the newsletter is queued at once.
- [db] A bulletin that covers a week, not a month, keeps today's behaviour and goes live on publish.
- [browser] In admin, the bulletin list shows `Objava: ned. 27. 12. 2026 ob 6.00` on the January row.

**Verification:**
- New tests: `lib/bulletin/schedule.test.ts`, extend `lib/bulletin/service.test.ts`
- dev-browser flow: upload the January PDF, then publish, check the label, then open `/oznanila` (still December)
- Regression risk: bulletin publish, newsletter queue, the bulletin archive.

### US-003: Misel dneva and svetnik dneva from hozana.si
**Description:** As a visitor, I want today's saint and one thought from the Gospel, in the places that already show the liturgical day.

**Acceptance Criteria:**
- [unit] `parseOsnovniPodatki` (or the `api.php` parser when `HOZANA_API_KEY` is set) returns `saint: string | null` and `thought: string | null` for the fixture day `2026-10-28`. Here `saint = "Sv. Simon in Juda Tadej, apostola"` and `thought` is the Gospel line.
- [unit] When hozana gives no saint or thought for a day, the field is `null` and nothing renders (no empty label).
- [db] The homepage "this week" tile (`ThisWeek.tsx`) and `/berila` show `Svetnik dneva: …` and `Misel dneva: »…«` with the hozana source line, when the data exists.
- [browser] `/berila` with the API key unset still renders. It shows the liturgical day and the hozana link, and logs 0 console errors.

**Verification:**
- New tests: extend `lib/liturgy/hozana.test.ts` with a new fixture in `__fixtures__/`
- Regression risk: the homepage "this week" tile and `/berila` fallback.
- Note: the user will provide `HOZANA_API_KEY` later. The code must work without it.

### US-004: Every Mass up to Sunday names its church
**Description:** As a parishioner, I want to see which church each Mass is in.

**Acceptance Criteria:**
- [db] With seeded Masses Wed 2026-12-02 18:00 Marijina cerkev, Sat 12-05 18:00 Sv. Križ, Sun 12-06 08:00 Sv. Križ and Sun 12-06 10:00 Marijina cerkev, the homepage list (`MassList`) renders 4 rows. Each row contains a church name, using the short name from `0a6f5fe` where space is tight.
- [browser] On `/` at 390 px, every Mass row up to Sunday shows its church and does not overflow (`scrollWidth <= clientWidth`).

**Verification:**
- New tests: `components/masses/MassList.test.tsx`
- Regression risk: the week tile layout from `0a6f5fe`.

### US-005: UPN on /daruj without the payer's address
**Description:** As a donor, I don't want to type my address to get a UPN QR.

**Acceptance Criteria:**
- [unit] `UpnSlip` renders no `Ulica plačnika` or `Pošta in kraj plačnika` inputs. The label reads `Ime plačnika`.
- [unit] The QR payload built with name `Ana Novak`, amount `20,00`, no street and no city is a valid UPN QR payload: the payer address fields are empty, and the checksum and length pass the existing validator.
- [browser] On `/daruj`, typing `Ana Novak` and `20` updates the QR, and the console has 0 errors.

**Verification:**
- New tests: extend the UPN tests in `components/giving/`
- Regression risk: the footer giving QR (`FooterGiving`).

### US-006: Monthly and/or weekly e-mail at signup
**Description:** As a reader, I want to choose monthly bulletins, a weekly e-mail, or both.

**Acceptance Criteria:**
- [db] A migration adds `wantsMonthly boolean default true` and `wantsWeekly boolean default false` to `newsletter_subscribers`. Existing rows end up monthly only.
- [db] Submitting `SubscribeForm` with no box ticked fails with `Izberite vsaj eno obvestilo.` and creates no row.
- [db] Submitting `ana@example.com` with only weekly ticked creates a pending row with `wantsMonthly=false, wantsWeekly=true`. The confirmation text names "tedenska obvestila".
- [db] A bulletin newsletter goes only to active subscribers with `wantsMonthly`. With the seed (3 monthly, 2 weekly, 1 both), it is queued for **4** addresses, not 6.
- [db] The unsubscribe page lets a subscriber turn off either list or both. Turning off both sets `status=unsubscribed`.
- [browser] The form shows two checkboxes, `Mesečna oznanila` (checked) and `Tedenska obvestila (vsako nedeljo)`. Its copy no longer says "enkrat mesečno" only.

**Verification:**
- New tests: extend `lib/newsletter/newsletter.test.ts`
- Regression risk: double opt-in, the throttled outbox, unsubscribe links.

### US-007: Weekly e-mail every Sunday
**Description:** As a weekly subscriber, I want the coming week's Masses, intentions and events every Sunday.

**Acceptance Criteria:**
- [unit] `buildWeeklyMail(weekOf 2026-12-07)` contains every Mass Mon 12-07 to Sun 12-13, each with its time, church and intentions, plus that week's events. The subject is `Župnija Pirniče — teden 7.–13. 12. 2026`.
- [db] With TEST_NOW = Sun 2026-12-06T12:00, the scheduler queues the weekly mail once per active subscriber with `wantsWeekly`. With the seed that is **3** (2 weekly + 1 both). A second run the same day queues 0.
- [db] A week with no Masses and no events sends nothing and logs `[tedenska] prazen teden`.
- [db] Every weekly mail has the same unsubscribe link as the monthly one.

**Verification:**
- New tests: `lib/newsletter/weekly.test.ts`
- Regression risk: the outbox rate limit (Resend).

### US-008: Verouk — online enrolment only, no paper enrolment documents
**Description:** As the parish, I want enrolment only through the website, so no printable enrolment form is offered.

**Acceptance Criteria:**
- [db] `/verouk` and `/dokumenti` list no document whose category or title marks it as an enrolment form (`prijavnica`/`vpisnica`). Other verouk documents (urnik and so on) still show. With the seed (1 prijavnica + 2 others) the list shows **2**.
- [db] The `/verouk` page's primary call to action is `Vpis v verouk` and links to `/verouk/vpis`. No PDF enrolment link exists.
- [db] The 9th-grade group's location reads `Pevska soba v župnišču` (a data fix through an engine action, recorded in history).

**Verification:**
- New tests: extend the verouk page and data tests
- Regression risk: the `/dokumenti` list and search.

### US-009: Birma only in years it takes place
**Description:** As the priest, I want to switch birma on in the years we have it, and off otherwise, without losing its content.

**Acceptance Criteria:**
- [db] Settings has a new flag `birmaThisYear` (default `false`), changed by the engine action `settings.birma` (history and undo).
- [db] With the flag `false`, nothing about birma is public: the birma tab in `lib/sacraments/tabs.ts`, birma events in `lib/data/events.ts`, birma search results and the birma verouk group. Its content stays in admin.
- [db] With the flag `true`, all of the above shows again, unchanged.
- [browser] In admin → Nastavitve, the switch `Birma letos` toggles the flag and the toast reads `Shranjeno`.

**Verification:**
- New tests: `lib/sacraments/birma.test.ts`
- Regression risk: `/zakramenti` (currently off the public site, `ecdda05`) and search.

### US-010: Annual calendar on /koledar (pastoral year, September to August)
**Description:** As a parishioner, I want one page with the whole year's events and links to the PDF and the seasonal calendars (Advent, oratorij).

**Acceptance Criteria:**
- [unit] `pastoralYear(2026-12-02)` returns `{ from: 2026-09-01, to: 2027-08-31, label: "2026/27" }`. `pastoralYear(2027-09-01)` returns `2027/28`.
- [db] `/koledar` lists every public event of the current pastoral year, grouped by month from September to August. With the seed (14 events in 2026/27 and 3 in 2025/26) it shows **14**. `?leto=2025-26` shows **3**.
- [db] Events tagged `advent` or `oratorij` show a season badge. Inside its season, a link `Adventni koledar` or `Oratorijski koledar` appears at the top and filters to that tag. With the seed (4 advent events) the filter shows **4**.
- [db] When the editor attaches a PDF to the pastoral year (engine action `calendar.setPdf`), `/koledar` shows `Prenesi letni koledar (PDF)`.
- [db] `/koledar` links the `/koledar.ics` feed and `/dogodki`. Nav and footer link `/koledar`. During Advent (from 2026-11-29 to 12-24), the homepage shows a link to the Advent filter.
- [browser] At 390 px the months stack, the page does not scroll sideways, and the console has 0 errors.

**Verification:**
- New tests: `lib/koledar/pastoral-year.test.ts`, `app/(site)/koledar/page.test.ts`
- Regression risk: `/dogodki`, `/dogodki/arhiv` and `/koledar.ics`.

### US-011: "O župniji" like the old site
**Description:** As the parish, I want "O župniji" to keep the old site's meaning, structure and text, tidied a little for the new design.

**Acceptance Criteria:**
- [db] `/zupnija` has the same sections in the same order as the old zupnija-pirnice.si "O župniji" page. The section list is fixed in `tasks/old-site-o-zupniji.md`, captured before the build. The text matches it, with only typographic fixes and split paragraphs allowed.
- [db] The content is editable in the editor (not hard-coded) and comes from the content store.
- [browser] A side-by-side check of the old page and the new `/zupnija` lists each section as matching or differing.

**Verification:**
- Capture the old page first (dev-browser: text + screenshot), then seed the content.
- Regression risk: `/zupnija` sub-pages (cerkve, duhovniki, skupine).

### US-012: Children's groups and councils on /zupnija
**Description:** As a parent, I want children's groups on the parish page. As a parishioner, I want to see ŽGS, ŽPS and other councils.

**Acceptance Criteria:**
- [db] Groups get a `category` field: `otroci` | `mladi` | `odrasli` | `sveti` (councils and committees) | `drugo`, default `drugo`. It is changed through the existing group engine action.
- [db] `/zupnija` shows a section `Za otroke` with every `otroci` group and a section `Sveti in odbori` with every `sveti` group. With the seed (3 children's groups, 2 councils, 4 others) they show **3** and **2**.
- [db] `/zupnija/skupine` can filter by category. `?kategorija=sveti` shows **2** of 9.
- [db] A council's group page lists its members (people), each with a role in the group, for example `predsednik`.
- [db] The group texts the parish sends are imported later. Until then, a group without a description shows only its summary, never sample text.

**Verification:**
- New tests: extend the groups data tests
- Regression risk: `/zupnija/skupine` search (`GroupSearch`).

### US-013: Person profiles with per-field visibility
**Description:** As the parish, I want each person's profile to show contacts. The person decides which ones are public.

**Acceptance Criteria:**
- [db] Person has `showPhoto`, `showEmail` and `showPhone` (default `false`). These replace the single `showContact`. A migration maps `showContact=true` to `showEmail=true, showPhone=true`.
- [db] Public pages (`ContactBlock`, `PageSections`, group pages, `/zupnija/duhovniki`) render a field only when its flag is `true`. The seeded person `Marija Kos` has email `marija@example.com` with `showEmail=false`, and that address appears in **no** public HTML.
- [db] Name and role always show.
- [browser] In admin → Ljudje → profile, three switches `Javno: slika / e-pošta / telefon` save, and the change is in history.

**Verification:**
- New tests: `lib/people/visibility.test.ts`
- Regression risk: the contact page and the priest's contact block.

### US-014: Cerkev sv. Tomaža out of Mass intentions
**Description:** As the parish, I don't accept Mass intentions for sv. Tomaž and don't publish any for it.

**Acceptance Criteria:**
- [db] Churches get `acceptsIntentions boolean default true`, set to `false` for `sv-tomaz`.
- [db] `/masni-nameni/prosnja` does not offer `Cerkev sv. Tomaža`. A forged POST with `church=sv-tomaz` returns the error `Za to cerkev mašnih namenov ne sprejemamo.` and stores nothing.
- [db] Public intention lists (`/masni-nameni`, the homepage, the weekly e-mail) never show an intention at sv. Tomaž. Masses at sv. Tomaž still show, without intentions.
- [db] The Koledar.xlsx import (`a056e1a`) skips sv. Tomaž rows with the warning `Cerkev sv. Tomaža: mašni nameni se ne objavljajo`.

**Verification:**
- New tests: extend `lib/mase/requests.test.ts` and the intention import tests
- Regression risk: the intention import, `/masni-nameni`.

### US-015: Every form goes to the parish inbox and into admin
**Description:** As the priest, I want every submission from every form both in my e-mail and in the editor.

**Acceptance Criteria:**
- [db] Each public form calls `mailParish` once per successful submission: contact, Mass intention, verouk enrolment, newsletter signup notice, event signup and group signup. Each is stored in Postgres and shown in an admin inbox. With 6 submissions, one per form, `sendMail` is called 6 times, all to `contactFormRecipient` (otherwise the parish e-mail).
- [db] When the recipient is missing, the submission is still stored and admin shows the warning `Nastavite prejemnika sporočil`.

**Verification:**
- New tests: `lib/forms/all-forms-mail.test.ts`
- Regression risk: the rate limits and honeypot in `lib/forms/public.ts`.

### US-016: Signup forms for events and groups
**Description:** As the parish, I want people to sign up for events (oratorij, romanje …) and for groups online.

**Acceptance Criteria:**
- [db] An event has `signupOpen boolean` and an optional `signupDeadline`. A group has `signupOpen boolean`. Both are changed through engine actions.
- [db] With `signupOpen=true`, the event or group page shows a form with these fields: name, e-mail, phone (optional), a number of people (events only), a message, and consent.
- [db] Submitting `Ana Novak / ana@example.com / 2` for the event `Oratorij 2027` stores a signup linked to the event and mails the parish (US-015). The admin inbox for that event shows 1 signup.
- [db] After `signupDeadline`, or with `signupOpen=false`, the form is not rendered and a POST returns `Prijave so zaprte.`
- [browser] Submitting the event form shows `Hvala, prijava je oddana.`, the network shows a 2xx response, and the console has 0 errors.

**Verification:**
- New tests: `lib/forms/signup.test.ts`
- Regression risk: the event and group pages, the shared form kit (`components/forms/kit.tsx`).

### US-017: The MCP connector knows everything new
**Description:** As the priest using an AI client, I want to read and change everything this PRD adds, just as I can in the editor.

**Acceptance Criteria:**
- [mcp] Each new engine action has a line in `ACTION_DESCRIPTIONS` (`lib/mcp/actions.ts`), and the existing test fails if one is missing. The new actions are `settings.birma`, `calendar.setPdf`, `bulletin.setGoLive`, `event.signup`, `group.signup`, `group.category`, `person.visibility` and `church.acceptsIntentions`. `list_actions` returns each of them with a zod JSON Schema.
- [mcp] `get_overview` additionally returns:
  - `birmaThisYear`;
  - the next bulletin's `goLiveAt`;
  - the subscriber counts `{ monthly, weekly, both }`;
  - open signups per event and group, with their counts;
  - the current pastoral year and its PDF;
  - today's saint and thought (or `null`).
- [mcp] `perform_action settings.birma {on:true}`, run by the owner, flips the flag. It appears in history and `undo_last` reverts it. Run by a non-owner, it goes to `list_pending`, as it would in the editor.
- [mcp] `list_content` and `get_content` return the new fields: group `category`, person `show*` flags, church `acceptsIntentions` and event `signupOpen`/`signupDeadline`.
- [mcp] The server instructions (`INSTRUCTIONS` in `lib/mcp/server.ts`) mention the name rule ("Župnija Pirniče" only), the last-Sunday bulletin rule, and that sv. Tomaž takes no intentions.
- [db] `docs/TECHNICAL.md` (AI connector section) and `docs/NAVODILA-ZA-UREJANJE.md` describe the new actions.

**Verification:**
- New tests: extend `lib/mcp/mcp.test.ts`
- Regression risk: OAuth and the guard (unchanged), the approval flow.

## 4. Functional requirements

- FR-1: The text "pod Šmarno goro" appears in no rendered page, metadata or mail. The name is "Župnija Pirniče".
- FR-2: A monthly bulletin has a `goLiveAt`, which defaults to 06:00 on the last Sunday of the month before the month it covers. Before `goLiveAt` it is not public. At `goLiveAt` it becomes current and the monthly newsletter is queued once.
- FR-3: The editor can publish a bulletin immediately, overriding `goLiveAt`.
- FR-4: The homepage tile and `/berila` show the saint and the thought of the day from hozana.si when present. They work without `HOZANA_API_KEY`.
- FR-5: Every listed Mass shows its church.
- FR-6: The UPN form on `/daruj` asks only for the payer's name and the amount.
- FR-7: Subscribers choose monthly and/or weekly (at least one). Existing subscribers are monthly.
- FR-8: Every Sunday at 12:00 Europe/Ljubljana, a weekly mail with the next Mon–Sun Masses, intentions and events goes to weekly subscribers. Empty weeks are skipped.
- FR-9: No paper enrolment documents for verouk. Enrolment happens only at `/verouk/vpis`.
- FR-10: The 9th-grade verouk group meets in "Pevska soba v župnišču".
- FR-11: Birma is public only when `birmaThisYear` is true.
- FR-12: `/koledar` shows the pastoral year (1 Sept to 31 Aug) from events. It has year switching, Advent and oratorij season filters, an optional PDF, and links to `.ics` and `/dogodki`.
- FR-13: `/zupnija` follows the old site's "O župniji" structure and text, editable in the editor.
- FR-14: Groups have a category. `/zupnija` lists the children's groups and the councils (`sveti`).
- FR-15: Person contact fields (photo, e-mail, phone) are public only when their flag is on.
- FR-16: Churches can refuse intentions. Sv. Tomaž refuses, and its intentions are never public.
- FR-17: Every public form mails the parish inbox and is stored in admin.
- FR-18: Events and groups can open online signups.
- FR-19: Every new field and action is available over MCP (`get_overview`, `list_content`/`get_content`, `list_actions`/`perform_action`) under the same permissions, approval, history and undo.

## 5. Non-goals

- No new visual design. Use design system v3 as it is.
- No writing or importing the group texts now. The parish will send them, and the import is a follow-up task.
- No payment or online fee for event signups.
- No per-form recipients. Everything goes to one parish inbox.
- No SMS or push notifications.
- No uploading files over MCP (still on the existing "not over MCP yet" list), except that `calendar.setPdf` takes an already-uploaded file id.

## 6. Design considerations

- **Prototype artifact:** none (the user skipped it). Follow design system v3 and the existing components.
- Reuse:
  - `PageHeader`, the `tile` cards, `EventCard`, `GroupCard`, `ContactBlock`;
  - the form kit (`components/forms/kit.tsx`, `FormPage`);
  - `SubscribeForm` and `MassList`;
  - the admin `ui.tsx` switches and `Toast`.
- `/koledar`: month headings, with `EventCard` rows in a compact variant.
- "O župniji": the old site's structure, laid out in the existing page sections (`PageSections`).

## 7. Technical considerations

- Content lives in Postgres behind the change engine (Sanity is retired). Every write is an engine action with history and undo. MCP picks it up only through `ACTION_DESCRIPTIONS`.
- Scheduling: the bulletin go-live and the weekly mail need a periodic job. Reuse the existing outbox runner if there is one. Otherwise add one cron entry on t4a (`infra/`) that calls a protected route every 15 min. It must be idempotent: `newsletterQueuedAt`, plus a `weekly_sent(weekStart)` row.
- hozana: `osnovni_podatki.json` already gives `title` and `gospelLine`. Check what `api.php` adds once the key arrives (Open question 1).
- Migrations, through drizzle:
  - subscriber flags;
  - bulletin `goLiveAt`;
  - the settings flag;
  - group `category`;
  - person visibility flags;
  - church `acceptsIntentions`;
  - event and group signup fields;
  - a `signups` table.
- The Koledar.xlsx import must respect `acceptsIntentions`.

## 8. Success metrics

- No paper verouk enrolments in 2027. All enrolments arrive through the site.
- At least 30% of current newsletter subscribers stay subscribed after the weekly option launches, and weekly signups grow month over month.
- The priest publishes the January 2027 bulletin before 27 December without having to come back on Sunday.
- 100% of form submissions are present both in the inbox and in admin (spot check of 10).
- Every change the priest makes in the editor can also be made through the MCP connector.

## 9. Open questions

1. hozana `api.php`: does it return its own "misel dneva"? Until it does, the thought is the Gospel line from `osnovni_podatki.json`.
2. What time should the bulletin go live on the last Sunday (assumed 06:00), and when should the weekly mail go out (assumed 12:00)?
3. The list of councils and groups, and their texts and members (the parish will send them).
4. The old site's "O župniji" URL. It must be captured before the old site goes away.
5. Is the advent/oratorij "calendar" only events, or also a separate PDF? For now: events with a season tag, plus the optional year PDF.
6. Signup forms: which extra fields do oratorij and romanje need (child's age, T-shirt size …)? For now: the common fields only.

## 10. Verification checklist

### Per-change coverage

**Change 1: Name**
- [x] Frontend: no "Šmarno" in footer, meta or mail
- [x] Validation: N/A (copy only)
- [x] Backend storage: settings name = "Župnija Pirniče"
- [x] Round-trip: change the name in settings, reload, check the footer
- [x] Edge cases: OG tags and mail sender
- [x] Org scoping: N/A (single parish)

**Change 2: Bulletin go-live on the last Sunday**
- [x] Frontend: admin label `Objava: ned. 27. 12. 2026 ob 6.00`
- [x] Validation: a `goLiveAt` in the past means it goes live at once
- [x] Backend storage: `goLiveAt` column
- [x] Round-trip: publish → hidden → clock moves → visible → newsletter sent once
- [x] Edge cases: a weekly bulletin, a month whose last Sunday is the 31st, "Objavi takoj"
- [x] MCP: `bulletin.setGoLive` and `get_overview.goLiveAt`

**Change 3: Saint and thought**
- [x] Frontend: tile and `/berila` labels
- [x] Edge cases: null fields, hozana down, no key
- [x] MCP: in `get_overview`

**Change 4: Church on every Mass** ✓ (frontend, 390 px overflow)

**Change 5: UPN without address** ✓ (no address inputs, valid payload)

**Change 6: Monthly and weekly subscription**
- [x] Frontend: two checkboxes
- [x] Validation: at least one is required
- [x] Backend storage: `wantsMonthly`/`wantsWeekly`
- [x] Round-trip: subscribe weekly → confirm → unsubscribe from weekly only
- [x] Edge cases: existing rows become monthly. Divergent counts: the monthly send goes to 4 of 6, the weekly to 3 of 6
- [x] MCP: subscriber counts

**Change 7: Weekly mail** ✓ (content, once per Sunday, empty week skipped)

**Change 8: Verouk documents and the 9th grade** ✓ (2 of 3 documents shown; the location fixed)

**Change 9: Birma switch** ✓ (hidden and shown; content kept; history and undo; MCP)

**Change 10: /koledar**
- [x] Frontend: months September to August, season badges, PDF link, nav link
- [x] Validation: an invalid `?leto=` falls back to the current year
- [x] Backend: 14 events in 2026/27, not 17; Advent filter 4
- [x] Round-trip: `?leto=2025-26` survives a refresh
- [x] Edge cases: an empty year shows `V tem letu še ni dogodkov.`
- [x] MCP: `calendar.setPdf`, the year in `get_overview`

**Change 11: O župniji** ✓ (section-by-section parity with the old page)

**Change 12: Group category, children's groups and councils** ✓ (3 and 2 on `/zupnija`; the filter shows 2 of 9; MCP)

**Change 13: Person visibility** ✓ (a hidden e-mail is absent from all HTML; the migration mapping; MCP)

**Change 14: Sv. Tomaž** ✓ (not in the form; forged POST rejected; no intentions in public lists; import skip)

**Change 15: All forms mail and store** ✓ (6 of 6 mailed and stored; missing recipient warning)

**Change 16: Event and group signups** ✓ (open, closed, deadline; stored, mailed, shown in admin; MCP)

**Change 17: MCP coverage** ✓ (`ACTION_DESCRIPTIONS` test; `get_overview` fields; permissions and approval; docs)

### Test data setup

Add to `web/src/test/seed.ts` (or `npm run db:seed`):
- Masses Wed 2026-12-02 to Sun 12-06 as in US-004, plus Mon 12-07 to Sun 12-13 for the weekly mail. One Mass at sv. Tomaž with an intention `+ Test Tomaž` that must never appear in public.
- Subscribers: 3 monthly-only, 2 weekly-only, 1 both (all active), plus 1 pending (it gets nothing).
- Bulletins: December 2026 (live), January 2027 (published, `goLiveAt` 2026-12-27 06:00).
- Events:
  - 14 in 2026/27, 4 of them tagged `advent` and 1 tagged `oratorij` (`Oratorij 2027`, signups open, deadline 2027-06-30);
  - 3 in 2025/26;
  - 1 birma event.
- Groups:
  - 3 `otroci`;
  - 2 `sveti` (`Župnijski gospodarski svet`, `Župnijski pastoralni svet`);
  - 4 others;
  - 9th-grade verouk, location `Pevska soba v župnišču`.
- People: `Marija Kos`, e-mail `marija@example.com` with `showEmail=false`; the priest with every flag `true`.
- Verouk documents: 1 `Prijavnica za verouk (PDF)`, 2 others.
- Settings: `birmaThisYear=false`, `contactFormRecipient=zupnija@example.com`.
- Cleanup: the test DB is reset per run. Local dev seed data stays.

### Browser end-to-end

- [x] Test data seeded as above
- [x] Every `[browser]` criterion driven in dev-browser: DOM asserted, 0 console errors, network 2xx
- [x] Happy path:
  1. `/` shows no "Šmarno" and a church on every Mass row.
  2. Subscribe weekly only.
  3. `/koledar` shows 14 events; the Advent filter shows 4.
  4. On the `Oratorij 2027` event page, sign up.
  5. Admin shows the signup, and the dev outbox shows the parish mail.
  6. `/masni-nameni/prosnja` does not offer sv. Tomaž.
  7. `/daruj` has no address inputs.
- [x] Screenshots: `/koledar`, `/zupnija`, and `/daruj`, at 390 and 1440 px
- [x] Visual parity: N/A (no prototype). "O župniji" is instead compared section by section with the old site (US-011).

### Suite gates

- [x] Targeted `npm test -- <files>` passes for every changed area plus the new tests. The full `npm test` runs once before the push.
- [x] `npm run typecheck` passes
- [x] `npm run lint` passes
- [x] `npm run build` passes
- [x] MCP: `lib/mcp/mcp.test.ts` passes, including the `ACTION_DESCRIPTIONS` completeness check
- [x] Evidence reported: test output plus dev-browser assertions, not "looks good"

### Evidence

Ticked on 2026-12-02 against `tasks/verification-meeting-fixes-dec-2026/README.md`: the targeted and full Vitest runs (60 files, 576 tests), typecheck, lint (0 errors), `next build`, and 42 browser assertions (`browser-check-output.txt`) with screenshots of /koledar, /zupnija and /daruj at 390 and 1440 px.
