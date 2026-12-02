/**
 * US-014: Cerkev sv. Tomaža takes no Mass intentions: not offered on
 * /masni-nameni/prosnja, a forged request is refused and stores nothing, no
 * intention at sv. Tomaž is ever public (its Masses still are), the editor and
 * the import refuse or skip them.
 */
import { eq } from "drizzle-orm";
import { prerender } from "react-dom/static";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import RequestPage from "@/app/(site)/masni-nameni/prosnja/page";
import { db, schema } from "@/db";
import { loadActor } from "@/lib/admin/actor";
import { perform, undo } from "@/lib/admin/registry";
import type { Actor } from "@/lib/admin/sections";
import { setNow } from "@/lib/clock";
import { getMassDays } from "@/lib/data/masses";
import { seedSettings } from "@/lib/forms/test-support";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { buildWeeklyMail, weeklyContent } from "@/lib/newsletter/weekly";
import { resetDb } from "@/test/db";
import { seedParish, type SeededParish } from "@/test/seed";
import { parseKoledar, planKoledar } from "./koledar";
import { NO_INTENTIONS, submitIntentionRequest } from "./requests";

const html = async (el: Promise<React.ReactElement>) => new Response((await prerender(await el)).prelude).text();
let s: SeededParish;
let blaz: Actor;
let tomazMass = 0;

beforeEach(async () => {
  setNow("2026-10-27T10:00:00+01:00");
  await resetDb();
  s = await seedParish(db);
  await seedSettings();
  clearDevOutbox();
  blaz = (await loadActor(db, "blaz"))!;
  // A Mass at sv. Tomaž with an intention entered past the rules (e.g. by an old import).
  const [m] = await db.insert(schema.masses).values({ date: "2026-10-29", time: "17:00", churchId: s.churches.tomaz, source: "manual" }).returning();
  tomazMass = m.id;
  await db.insert(schema.intentions).values({ massId: m.id, kind: "deceased", text: "Test Tomaž" });
});
afterAll(() => setNow(process.env.TEST_NOW!));

describe("sv. Tomaž takes no intentions [db]", () => {
  it("the request form does not offer it", async () => {
    const page = await html(RequestPage());
    expect(page).toContain('value="sv-kriz"');
    expect(page).toContain('value="marijino-vnebovzetje"');
    expect(page).not.toContain('value="sv-tomaz"');
    expect(page).not.toContain("Sv. Tomaž");
  });

  it("a forged request for sv-tomaz is refused and stores nothing", async () => {
    const r = await submitIntentionRequest({ name: "Ana", contact: "041 123 456", text: "+ Janez", church: "sv-tomaz" }, { ip: "1.1.1.1" });
    expect(r).toMatchObject({ ok: false, message: "Za to cerkev mašnih namenov ne sprejemamo." });
    expect(await db.select().from(schema.intentionRequests)).toHaveLength(0);
    expect(devOutbox()).toHaveLength(0);
  });

  it("public lists never show an intention at sv. Tomaž; the Mass still shows", async () => {
    const days = await getMassDays("2026-10-25", "2026-10-31");
    const thu = days.find((d) => d.date === "2026-10-29")!;
    const tomaz = thu.masses.find((m) => m.church?.slug === "sv-tomaz")!;
    expect(tomaz.time).toBe("17:00");
    expect(tomaz.intentions).toEqual([]);
    expect(JSON.stringify(days)).not.toContain("Test Tomaž");
    // The weekly mail is built from the same data.
    expect(buildWeeklyMail(await weeklyContent("2026-10-26"), "https://x").text).not.toContain("Test Tomaž");
    const { default: IntentionsPage } = await import("@/app/(site)/masni-nameni/page");
    expect(await html(IntentionsPage({ searchParams: Promise.resolve({}) } as never))).not.toContain("Test Tomaž");
  });

  it("intention.add refuses its Masses; church.acceptsIntentions changes it (history, undo)", async () => {
    await expect(perform(blaz, "intention.add", { massId: tomazMass, text: "Janez", kind: "deceased" })).rejects.toThrow(NO_INTENTIONS);
    const r = await perform(blaz, "church.acceptsIntentions", { slug: "sv-tomaz", accepts: true });
    expect(r.status).toBe("applied");
    expect((await perform(blaz, "intention.add", { massId: tomazMass, text: "Janez", kind: "deceased" })).status).toBe("applied");
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "church.acceptsIntentions"));
    expect(h.label).toBe("Podružnična cerkev sv. Tomaža, apostola: sprejema mašne namene");
  });

  it("church.acceptsIntentions can be undone", async () => {
    const r = await perform(blaz, "church.acceptsIntentions", { slug: "sv-tomaz", accepts: true });
    if (r.status !== "applied") throw new Error();
    await undo(blaz, r.historyId);
    const [c] = await db.select().from(schema.churches).where(eq(schema.churches.slug, "sv-tomaz"));
    expect(c.acceptsIntentions).toBe(false);
  });

  it("the Koledar.xlsx import skips sv. Tomaž rows with the warning", async () => {
    const wb = XLSX.utils.book_new();
    const head = ["", "", "", "Datum", "Dan", "God", "Praznik:", "Sp. Pirniče", "Zg. Pirniče", "Sv. Tomaž", "Drugo"];
    const rows = [
      ["Prvi dan leta:", "1/1/26"],
      head,
      ["", "", "1", "28.10.2026", "", "", "", "", "+ Mimi Bračko", "+ Tone Tomaževec", ""],
      ["", "", "1", "30.10.2026", "", "", "", "sv. Tomaž: + Jože Pirc", "", "", ""],
      ["", "", "1", "31.10.2026", "", "", "", "", "", "", "sv. Tomaž ob 17.00: za farane"],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Nameni");
    const plan = await planKoledar(parseKoledar(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }))));
    expect(plan.skipped.map((x) => [x.date, x.warning])).toEqual([
      ["2026-10-28", "Cerkev sv. Tomaža: mašni nameni se ne objavljajo"],
      ["2026-10-30", "Cerkev sv. Tomaža: mašni nameni se ne objavljajo"],
      ["2026-10-31", "Cerkev sv. Tomaža: mašni nameni se ne objavljajo"],
    ]);
    expect(plan.changes.map((c) => c.church)).toEqual(["Marijina cerkev"]);
    expect(plan.other).toEqual([]);
    // A Mass at sv. Tomaž cannot be given intentions through the import action either.
    await expect(perform(blaz, "intentions.import", { items: [{ massId: tomazMass, intentions: [{ text: "Janez", kind: "deceased" }] }] })).rejects.toThrow("Cerkev sv. Tomaža");
  });
});
