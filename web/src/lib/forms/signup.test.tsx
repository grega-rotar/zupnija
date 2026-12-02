/**
 * US-016: online signups for events and groups. US-015 with them: all six
 * public forms mail the parish once and are stored.
 */
import { eq } from "drizzle-orm";
import { prerender } from "react-dom/static";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import EventPage from "@/app/(site)/dogodki/[slug]/page";
import GroupPage from "@/app/(site)/zupnija/skupine/[slug]/page";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { setNow } from "@/lib/clock";
import { eventSlug } from "@/lib/data/events";
import { getEvent, listEvents } from "@/lib/dogodki/queries";
import { PARISH, seedSettings, submitFour } from "@/lib/forms/test-support";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { makeUser, resetDb } from "@/test/db";
import { seedParish, type SeededParish } from "@/test/seed";
import type { Actor } from "@/lib/admin/sections";
import { listSubmissions } from "./inbox";
import { openSignups, SIGNUP_THANKS, SIGNUPS_CLOSED, submitSignup } from "./signup";

const html = async (el: Promise<React.ReactElement>) => new Response((await prerender(await el)).prelude).text();
const ANA = { name: "Ana Novak", email: "ana@example.com", people: "2", consent: "on" };
let s: SeededParish;
let owner: Actor;
let oratorij = 0;

beforeEach(async () => {
  setNow("2026-12-02T10:00:00+01:00");
  await resetDb();
  s = await seedParish(db);
  await seedSettings();
  clearDevOutbox();
  owner = await makeUser("owner", { isOwner: true, requiresApproval: false });
  const [ev] = await db
    .insert(schema.events)
    .values({ title: "Oratorij 2027", date: "2027-07-05", time: "08:00", place: "Župnišče", season: "oratorij", signupOpen: true, signupDeadline: "2027-06-30" })
    .returning();
  oratorij = ev.id;
  await db.insert(schema.content).values({
    id: "g-zbor",
    type: "parishGroup",
    slug: "otroski-pevski-zbor",
    data: { _id: "g-zbor", _type: "parishGroup", title: "Otroški pevski zbor", slug: { current: "otroski-pevski-zbor" }, summary: "Pojemo.", category: "otroci", signupOpen: true },
  });
});
afterAll(() => setNow(process.env.TEST_NOW!));

describe("event and group signups [db]", () => {
  it("an open event's page shows the form with its fields; a closed one doesn't", async () => {
    const page = await html(EventPage({ params: Promise.resolve({ slug: eventSlug(oratorij, "Oratorij 2027") }) }));
    for (const name of ["name", "email", "phone", "people", "message", "consent"]) expect(page).toContain(`name="${name}"`);
    expect(page.replace(/<!-- -->/g, "")).toContain("Prijave do 30. 6. 2027");
    await db.update(schema.events).set({ signupOpen: false }).where(eq(schema.events.id, oratorij));
    expect(await html(EventPage({ params: Promise.resolve({ slug: eventSlug(oratorij, "Oratorij 2027") }) }))).not.toContain('name="people"');
  });

  it("Ana Novak, 2 people → stored for the event, mailed to the parish, 1 signup in the editor", async () => {
    const r = await submitSignup({ kind: "event", eventId: oratorij }, ANA, { ip: "1.1.1.1" });
    expect(r).toEqual({ ok: true, message: SIGNUP_THANKS });
    const rows = await db.select().from(schema.signups);
    expect(rows).toMatchObject([{ eventId: oratorij, name: "Ana Novak", email: "ana@example.com", people: 2 }]);
    const mail = devOutbox().filter((m) => m.to === PARISH);
    expect(mail).toHaveLength(1);
    expect(mail[0].subject).toBe("Prijava na dogodek: Oratorij 2027");
    expect(mail[0].text).toContain("Število oseb: 2");
    expect((await getEvent(oratorij))?.signup).toMatchObject({ open: true, deadline: "2027-06-30", count: 1 });
    expect((await listEvents()).find((e) => e.id === oratorij)?.signup.count).toBe(1);
    expect((await listSubmissions())[0]).toMatchObject({ form: "dogodek", ref: `signup:event:${oratorij}:${rows[0].id}` });
    expect(await openSignups()).toMatchObject({ events: [{ id: oratorij, title: "Oratorij 2027", signups: 1 }], groups: [{ id: "g-zbor", signups: 0 }] });
  });

  it("closed, or after the deadline: no form and a POST answers »Prijave so zaprte.«", async () => {
    setNow("2027-07-01T10:00:00+01:00");
    expect(await submitSignup({ kind: "event", eventId: oratorij }, ANA, { ip: "1.1.1.2" })).toMatchObject({ ok: false, message: SIGNUPS_CLOSED });
    expect(await html(EventPage({ params: Promise.resolve({ slug: eventSlug(oratorij, "Oratorij 2027") }) }))).not.toContain('name="people"');
    setNow("2026-12-02T10:00:00+01:00");
    await perform(owner, "event.signup", { eventId: oratorij, open: false });
    expect(await submitSignup({ kind: "event", eventId: oratorij }, ANA, { ip: "1.1.1.3" })).toMatchObject({ ok: false, message: SIGNUPS_CLOSED });
    expect(await db.select().from(schema.signups)).toHaveLength(0);
    expect(devOutbox()).toHaveLength(0);
  });

  it("consent is required; the honeypot still drops bots", async () => {
    expect(await submitSignup({ kind: "event", eventId: oratorij }, { ...ANA, consent: "" }, { ip: "1.1.1.4" })).toMatchObject({ ok: false, fieldErrors: { consent: "Potrebujemo vaše soglasje." } });
    expect((await submitSignup({ kind: "event", eventId: oratorij }, { ...ANA, website: "x" }, { ip: "1.1.1.5" })).ok).toBe(true);
    expect(await db.select().from(schema.signups)).toHaveLength(0);
  });

  it("a group with signups open: the form on its page, the signup stored and mailed; group.signup closes it", async () => {
    const page = await html(GroupPage({ params: Promise.resolve({ slug: "otroski-pevski-zbor" }) }));
    expect(page).toContain("Prijava v skupino");
    expect(page).not.toContain('name="people"');
    expect((await submitSignup({ kind: "group", slug: "otroski-pevski-zbor" }, { name: "Ana", email: "ana@example.com", consent: "on" }, { ip: "1.1.1.6" })).ok).toBe(true);
    expect(await db.select().from(schema.signups)).toMatchObject([{ groupId: "g-zbor", eventId: null }]);
    const r = await perform(owner, "group.signup", { id: "g-zbor", open: false });
    expect(r.status).toBe("applied");
    expect(await submitSignup({ kind: "group", slug: "otroski-pevski-zbor" }, { name: "B", email: "b@example.com", consent: "on" }, { ip: "1.1.1.7" })).toMatchObject({ message: SIGNUPS_CLOSED });
    if (r.status !== "applied") throw new Error();
    await undo(owner, r.historyId);
    expect((await submitSignup({ kind: "group", slug: "otroski-pevski-zbor" }, { name: "B", email: "b@example.com", consent: "on" }, { ip: "1.1.1.8" })).ok).toBe(true);
  });

  it("event.signup: in history, a helper's waits for approval", async () => {
    const r = await perform(owner, "event.signup", { eventId: oratorij, open: true, deadline: "2027-06-15" });
    expect(r.status).toBe("applied");
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "event.signup"));
    expect(h.label).toBe("Prijave na dogodek Oratorij 2027: odprte do 15. 6. 2027");
    const helper = await makeUser("tone2", { sections: ["dogodki"], requiresApproval: true });
    expect((await perform(helper, "event.signup", { eventId: oratorij, open: false })).status).toBe("pending");
  });
});

describe("US-015 with all six forms [db]", () => {
  it("contact, intention, enrolment, newsletter, event and group signup: 6 mails, all to contactFormRecipient, 6 stored", async () => {
    await submitFour(s.groups.g46);
    expect((await submitSignup({ kind: "event", eventId: oratorij }, ANA, { ip: "2.2.2.1" })).ok).toBe(true);
    expect((await submitSignup({ kind: "group", slug: "otroski-pevski-zbor" }, { name: "Ana", email: "ana@example.com", consent: "on" }, { ip: "2.2.2.2" })).ok).toBe(true);
    const toParish = devOutbox().filter((m) => m.to === PARISH);
    expect(toParish).toHaveLength(6);
    expect((await listSubmissions()).map((x) => x.form).sort()).toEqual(["dogodek", "kontakt", "namen", "obvestila", "skupina", "vpis"]);
  });
});
