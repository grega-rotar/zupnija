# Changes after the parish meeting (December 2026)

Status: built (2026-12-02) · PRD: `tasks/prd-meeting-fixes-dec-2026.md` · Design: no prototype (user skipped)

## Purpose

These are the changes the parish asked for at the December 2026 meeting:
- the name;
- the bulletin timing;
- daily liturgical content;
- the newsletter;
- verouk and birma;
- the annual calendar;
- "O župniji", groups and people;
- sv. Tomaž;
- form mail.

Every change is also reachable through the MCP connector.

## Scope

- Name: "Župnija Pirniče" only. "pod Šmarno goro" is removed.
- Monthly bulletin: goes live, and is e-mailed, at 06:00 on the last Sunday of the month before. "Objavi takoj" overrides this.
- hozana: the saint and thought of the day, shown on the homepage tile and on `/berila`. Full readings need no key (yesterday to tomorrow).
- Mass lists: the church on every Mass.
- `/daruj`: the UPN asks only for the payer's name and the amount.
- Newsletter: monthly and/or weekly. The weekly mail goes out every Sunday with the next week's Masses, intentions and events.
- Verouk: online enrolment only, with no paper enrolment documents. The 9th grade meets in "Pevska soba v župnišču".
- Birma: an editor switch, `birmaThisYear`.
- `/koledar`: the pastoral year (September to August) from events, with Advent and oratorij filters, an optional PDF, and links to `.ics` and `/dogodki`.
- `/zupnija`: the old site's "O župniji" structure and text, plus sections `Za otroke` and `Sveti in odbori`.
- People: per-field visibility for photo, e-mail and phone.
- Sv. Tomaž: takes no Mass intentions, and none are published.
- Forms: all of them mail the parish inbox and are stored in admin. New event and group signups.
- MCP: new actions in `ACTION_DESCRIPTIONS`, new fields in `get_overview` and `get_content`, updated `INSTRUCTIONS`.

## Data model changes

- `newsletter_subscribers`: `wantsMonthly` (default true), `wantsWeekly` (default false).
- Bulletin: `goLiveAt`. Weekly mail log: `weekly_sent(weekStart)`.
- Settings: `birmaThisYear`.
- Group: `category` (`otroci|mladi|odrasli|sveti|drugo`), `signupOpen`.
- Person: `showPhoto`, `showEmail`, `showPhone` (replace `showContact`).
- Church: `acceptsIntentions`.
- Event: `signupOpen`, `signupDeadline`. New `signups` table.
- Pastoral year PDF (`calendar.setPdf`).

## Routes

- New: `/koledar` (`?leto=YYYY-YY`, season filters)
- Changed: `/`, `/berila`, `/oznanila`, `/daruj`, `/verouk`, `/dokumenti`, `/zupnija`, `/zupnija/skupine` (`?kategorija=`), `/masni-nameni`, `/masni-nameni/prosnja`, event and group pages (signup form)
- A protected scheduler route for the go-live and the weekly mail

## Key decisions

- One PRD for all the meeting items.
- Councils are groups with category `sveti`, not a separate model.
- One parish inbox for all forms. Submissions are also kept in admin.
- The group texts come from the parish later (a follow-up import).
