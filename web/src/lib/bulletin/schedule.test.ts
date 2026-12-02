/**
 * US-002: next month's bulletin goes live, and is e-mailed, at 06:00 on the
 * last Sunday of the month before. TEST_NOW = Wed 2026-12-02 10:00.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { setNow } from "@/lib/clock";
import { getBulletinByStart, getCurrentBulletin, getPublishedPdf } from "@/lib/data/bulletins";
import { runSchedule } from "@/lib/schedule";
import { makeUser, resetDb } from "@/test/db";
import type { Actor } from "@/lib/admin/sections";
import { defaultGoLive, goLiveLabel, goLiveOnPublish, lastSundayOfMonth } from "./schedule";

const NOW = "2026-12-02T10:00:00+01:00";
afterAll(() => setNow(process.env.TEST_NOW!));

describe("lastSundayOfMonth [unit]", () => {
  it("December 2026 → 27th, January 2027 → 31st, November 2026 → 29th", () => {
    expect(lastSundayOfMonth(2026, 12)).toBe("2026-12-27");
    expect(lastSundayOfMonth(2027, 1)).toBe("2027-01-31");
    expect(lastSundayOfMonth(2026, 11)).toBe("2026-11-29");
  });

  it("a month's go-live is 06:00 Ljubljana on the last Sunday before it; a week has none", () => {
    expect(defaultGoLive("2027-01-01", "2027-01-31")?.toISOString()).toBe(new Date("2026-12-27T06:00:00+01:00").toISOString());
    // February 2027: last Sunday of January is the 31st.
    expect(defaultGoLive("2027-02-01", "2027-02-28")?.toISOString()).toBe(new Date("2027-01-31T06:00:00+01:00").toISOString());
    // April 2027: in summer time (CEST).
    expect(defaultGoLive("2027-04-01", "2027-04-30")?.toISOString()).toBe(new Date("2027-03-28T06:00:00+02:00").toISOString());
    expect(defaultGoLive("2026-12-06", "2026-12-12")).toBeNull();
    // A past go-live means at once.
    const now = new Date(NOW);
    expect(goLiveOnPublish("2026-12-01", "2026-12-31", now).toISOString()).toBe(now.toISOString());
    expect(goLiveOnPublish("2027-01-01", "2027-01-31", now, true).toISOString()).toBe(now.toISOString());
  });

  it("the editor's label", () => {
    expect(goLiveLabel(new Date("2026-12-27T06:00:00+01:00"))).toBe("Objava: ned. 27. 12. 2026 ob 6.00");
  });
});

// ── [db] ────────────────────────────────────────────────────────────────────
let blaz: Actor;
let marta: Actor;
const draft = (start: string, end: string, title: string) => ({
  readable: true,
  period: { start, end, title },
  days: [],
  notices: [{ id: "n1", text: `Obvestilo za ${title}` }],
  events: [],
});
async function draftBulletin(start: string, end: string, title: string) {
  const [b] = await db.insert(schema.bulletins).values({ periodStart: start, periodEnd: end, title, status: "draft", draft: draft(start, end, title) }).returning();
  return b.id;
}
const bulletin = async (id: number) => (await db.select().from(schema.bulletins).where(eq(schema.bulletins.id, id)))[0];
const queued = async (id: number) => (await db.select().from(schema.outbox).where(eq(schema.outbox.ref, `bulletin:${id}`))).length;

beforeEach(async () => {
  setNow(NOW);
  await resetDb();
  blaz = await makeUser("blaz", { isOwner: true, requiresApproval: false });
  marta = await makeUser("marta", { requiresApproval: true, sections: ["oznanila"] });
  const at = new Date("2026-11-29T06:00:00+01:00");
  await db.insert(schema.bulletins).values({ periodStart: "2026-12-01", periodEnd: "2026-12-31", title: "December 2026", status: "published", publishedAt: at, goLiveAt: at, mailedAt: at });
  await db.insert(schema.newsletterSubscribers).values(
    ["a", "b"].map((x) => ({ email: `${x}@example.com`, status: "active" as const, token: `t-${x}`, consentAt: at, confirmedAt: at })),
  );
});

describe("go-live [db]", () => {
  it("January published on 2 December waits for 27 December 06:00: not public, not mailed", async () => {
    const id = await draftBulletin("2027-01-01", "2027-01-31", "Januar 2027");
    const r = await perform(blaz, "bulletin.publish", { bulletinId: id });
    expect(r.status).toBe("applied");
    const b = await bulletin(id);
    expect(b.status).toBe("published");
    expect(b.goLiveAt?.toISOString()).toBe(new Date("2026-12-27T06:00:00+01:00").toISOString());
    expect(b.mailedAt).toBeNull();
    expect(await queued(id)).toBe(0);
    expect((await getCurrentBulletin())?.title).toBe("December 2026");
    // Its own page (/oznanila/teden/2027-01-01) and PDF route find nothing.
    expect(await getBulletinByStart("2027-01-01")).toBeNull();
    expect(await getPublishedPdf("2027-01-01")).toBeNull();
    // The scheduler before the go-live does nothing.
    expect(await runSchedule()).toMatchObject({ released: 0, queued: 0 });
  });

  it("at 06:01 on 27 December January is current, and its newsletter is queued exactly once", async () => {
    const id = await draftBulletin("2027-01-01", "2027-01-31", "Januar 2027");
    await perform(blaz, "bulletin.publish", { bulletinId: id });
    setNow("2026-12-27T06:01:00+01:00");
    expect((await getCurrentBulletin())?.title).toBe("Januar 2027");
    expect((await getBulletinByStart("2027-01-01"))?.title).toBe("Januar 2027");
    expect(await runSchedule()).toMatchObject({ released: 1, queued: 2 });
    expect((await bulletin(id)).mailedAt).not.toBeNull();
    expect(await runSchedule()).toMatchObject({ released: 0, queued: 0 });
    expect(await queued(id)).toBe(2);
    const [mail] = await db.select().from(schema.outbox).where(eq(schema.outbox.ref, `bulletin:${id}`));
    expect(mail.subject).toBe("Oznanila za januar 2027");
    expect(mail.text).toContain("Obvestilo za Januar 2027");
  });

  it("»Objavi takoj« at publish: goLiveAt = now and the newsletter is queued at once", async () => {
    const id = await draftBulletin("2027-01-01", "2027-01-31", "Januar 2027");
    await perform(blaz, "bulletin.publish", { bulletinId: id, now: true });
    const b = await bulletin(id);
    expect(b.goLiveAt?.toISOString()).toBe(new Date(NOW).toISOString());
    expect(await queued(id)).toBe(2);
    expect((await getCurrentBulletin())?.title).toBe("Januar 2027");
  });

  it("»Objavi takoj« later (bulletin.setGoLive): live and mailed now; recorded in history and undoable", async () => {
    const id = await draftBulletin("2027-01-01", "2027-01-31", "Januar 2027");
    await perform(blaz, "bulletin.publish", { bulletinId: id });
    const r = await perform(blaz, "bulletin.setGoLive", { bulletinId: id, at: null });
    expect(r.status).toBe("applied");
    expect((await bulletin(id)).goLiveAt?.toISOString()).toBe(new Date(NOW).toISOString());
    expect(await queued(id)).toBe(2);
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "bulletin.setGoLive"));
    expect(h.label).toBe("Objava oznanil za januar 2027: takoj");
    if (r.status !== "applied") throw new Error();
    await undo(blaz, r.historyId);
    expect((await bulletin(id)).goLiveAt?.toISOString()).toBe(new Date("2026-12-27T06:00:00+01:00").toISOString());
    // The newsletter stays queued once (mailed_at is kept on undo).
    expect(await runSchedule()).toMatchObject({ released: 0, queued: 0 });
  });

  it("a helper's setGoLive waits for the priest", async () => {
    const id = await draftBulletin("2027-01-01", "2027-01-31", "Januar 2027");
    await perform(blaz, "bulletin.publish", { bulletinId: id });
    expect((await perform(marta, "bulletin.setGoLive", { bulletinId: id, at: null })).status).toBe("pending");
    expect(await queued(id)).toBe(0);
  });

  it("a past go-live (December published on 2 December) goes live at once", async () => {
    await db.delete(schema.bulletins);
    const id = await draftBulletin("2026-12-01", "2026-12-31", "December 2026");
    await perform(blaz, "bulletin.publish", { bulletinId: id });
    expect((await bulletin(id)).goLiveAt?.toISOString()).toBe(new Date(NOW).toISOString());
    expect(await queued(id)).toBe(2);
    expect((await getCurrentBulletin())?.title).toBe("December 2026");
  });

  it("a weekly bulletin keeps today's behaviour: live and mailed on publish", async () => {
    const id = await draftBulletin("2026-12-06", "2026-12-12", "Teden 6. 12.–12. 12. 2026");
    await perform(blaz, "bulletin.publish", { bulletinId: id });
    expect((await bulletin(id)).goLiveAt?.toISOString()).toBe(new Date(NOW).toISOString());
    expect(await queued(id)).toBe(2);
    expect((await getBulletinByStart("2026-12-06"))?.title).toBe("Teden 6. 12.–12. 12. 2026");
    // The month covering today is still the current one.
    expect((await getCurrentBulletin())?.title).toBe("December 2026");
  });

  it("an older bulletin without goLiveAt stays public", async () => {
    await db.update(schema.bulletins).set({ goLiveAt: null });
    expect((await getCurrentBulletin())?.title).toBe("December 2026");
  });
});
