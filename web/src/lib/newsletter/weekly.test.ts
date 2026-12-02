/**
 * US-007: the weekly mail every Sunday from 12:00, with the coming Monday to
 * Sunday's Masses (time, church, intentions) and events.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { setNow } from "@/lib/clock";
import { runSchedule } from "@/lib/schedule";
import { resetDb } from "@/test/db";
import { buildWeeklyMail, queueWeekly, weeklyContent, weekSpan } from "./weekly";

const SUNDAY_NOON = "2026-12-06T12:00:00+01:00";
afterAll(() => setNow(process.env.TEST_NOW!));

async function seed({ masses = true, events = true } = {}) {
  const [marija, kriz] = await db
    .insert(schema.churches)
    .values([
      { slug: "marijino-vnebovzetje", name: "Cerkev Marije Vnebovzete", shortName: "Marijina cerkev", position: 1 },
      { slug: "sv-kriz", name: "Cerkev sv. Križa", shortName: "Sv. Križ", position: 2 },
    ])
    .returning();
  if (masses) {
    const rows = await db
      .insert(schema.masses)
      .values([
        { date: "2026-12-07", time: "18:30", churchId: kriz.id, source: "manual" },
        { date: "2026-12-09", time: "18:30", churchId: marija.id, source: "manual" },
        { date: "2026-12-12", time: "18:30", churchId: marija.id, source: "manual" },
        { date: "2026-12-13", time: "08:00", churchId: kriz.id, type: "sunday", source: "manual" },
        { date: "2026-12-13", time: "10:00", churchId: marija.id, type: "sunday", source: "manual" },
        // Outside the week: this Sunday and the Monday after.
        { date: "2026-12-06", time: "10:00", churchId: marija.id, source: "manual" },
        { date: "2026-12-14", time: "18:30", churchId: kriz.id, source: "manual" },
      ])
      .returning();
    await db.insert(schema.intentions).values([
      { massId: rows[0].id, kind: "deceased", text: "Jože Novak" },
      { massId: rows[1].id, kind: "thanksgiving", text: "v zahvalo" },
      { massId: rows[4].id, kind: "deceased", text: "Marija in Janez Kos" },
      { massId: rows[4].id, kind: "other", text: "za farane", position: 1 },
    ]);
  }
  if (events) {
    await db.insert(schema.events).values([
      { title: "Adventna duhovna obnova", date: "2026-12-10", time: "19:00", place: "Župnijska dvorana" },
      { title: "Miklavževanje", date: "2026-12-05", time: "17:00", place: "Dvorana" },
    ]);
  }
  const at = new Date("2026-11-01T10:00:00Z");
  const sub = (email: string, m: boolean, w: boolean, status: "active" | "pending" = "active") => ({ email, token: `tok-${email}`, status, consentAt: at, confirmedAt: at, wantsMonthly: m, wantsWeekly: w });
  await db.insert(schema.newsletterSubscribers).values([
    sub("m1@primer.si", true, false),
    sub("m2@primer.si", true, false),
    sub("m3@primer.si", true, false),
    sub("w1@primer.si", false, true),
    sub("w2@primer.si", false, true),
    sub("mw@primer.si", true, true),
    sub("p@primer.si", false, true, "pending"),
  ]);
}
const weekly = () => db.select().from(schema.outbox).where(eq(schema.outbox.ref, "weekly:2026-12-07")).orderBy(schema.outbox.id);

beforeEach(async () => {
  setNow(SUNDAY_NOON);
  await resetDb();
});

describe("buildWeeklyMail [unit]", () => {
  it("weekSpan", () => {
    expect(weekSpan("2026-12-07")).toBe("7.–13. 12. 2026");
    expect(weekSpan("2026-11-30")).toBe("30. 11.–6. 12. 2026");
    expect(weekSpan("2026-12-28")).toBe("28. 12. 2026–3. 1. 2027");
  });

  it("week of 7 December: every Mass Mon–Sun with time, church and intentions, and the week's events", async () => {
    await seed();
    const mail = buildWeeklyMail(await weeklyContent("2026-12-07"), "https://x/obvestila/odjava?token=t");
    expect(mail.subject).toBe("Župnija Pirniče — teden 7.–13. 12. 2026");
    for (const line of ["18.30, Sv. Križ", "18.30, Marijina cerkev", "8.00, Sv. Križ", "10.00, Marijina cerkev", "† Jože Novak", "v zahvalo", "† Marija in Janez Kos", "za farane"]) {
      expect(mail.text).toContain(line);
      expect(mail.html).toContain(line.replace("†", "†"));
    }
    expect(mail.text.match(/^• \d/gm)).toHaveLength(5);
    expect(mail.text).toContain("Adventna duhovna obnova — Četrtek, 10. december ob 19.00, Župnijska dvorana");
    expect(mail.text).not.toContain("Miklavževanje");
    expect(mail.text).not.toContain("14. december");
    expect(mail.text).toContain("https://x/obvestila/odjava?token=t");
  });
});

describe("queueing every Sunday [db]", () => {
  it("Sunday 12:00: once per active weekly subscriber (3); a second run the same day queues 0", async () => {
    await seed();
    expect(await queueWeekly()).toEqual({ week: "2026-12-07", queued: 3 });
    expect((await weekly()).map((m) => m.to)).toEqual(["w1@primer.si", "w2@primer.si", "mw@primer.si"]);
    expect(await queueWeekly()).toMatchObject({ queued: 0, skipped: "done" });
    setNow("2026-12-06T18:00:00+01:00");
    expect((await runSchedule()).weekly).toMatchObject({ queued: 0, skipped: "done" });
    expect(await weekly()).toHaveLength(3);
  });

  it("not before Sunday 12:00, and not on another day", async () => {
    await seed();
    setNow("2026-12-06T11:59:00+01:00");
    expect(await queueWeekly()).toMatchObject({ queued: 0, skipped: "not-yet" });
    setNow("2026-12-07T12:00:00+01:00");
    expect(await queueWeekly()).toMatchObject({ queued: 0, skipped: "not-yet" });
    expect(await weekly()).toHaveLength(0);
  });

  it("an empty week sends nothing and logs »[tedenska] prazen teden«", async () => {
    await seed({ masses: false, events: false });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await queueWeekly()).toMatchObject({ queued: 0, skipped: "empty" });
    expect(info.mock.calls.some((c) => String(c[0]).startsWith("[tedenska] prazen teden"))).toBe(true);
    expect(await weekly()).toHaveLength(0);
    info.mockRestore();
  });

  it("every weekly mail has the same personal link as the monthly one; one-click turns off the weekly list", async () => {
    await seed();
    await queueWeekly();
    for (const m of await weekly()) {
      const token = encodeURIComponent(`tok-${m.to}`);
      expect(m.text).toContain(`http://localhost:3000/obvestila/odjava?token=${token}`);
      expect(m.html).toContain(`/obvestila/odjava?token=${token}`);
      expect(m.headers).toEqual({
        "List-Unsubscribe": `<http://localhost:3000/obvestila/odjava?token=${token}&seznam=tedenska>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      });
    }
  });
});
