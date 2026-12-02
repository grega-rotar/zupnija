/**
 * US-010: /koledar lists the pastoral year's public events by month, with the
 * season badges and filters, the PDF, and the links. TEST_NOW = 2026-12-02.
 */
import { eq } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { setNow } from "@/lib/clock";
import { getKoledar } from "@/lib/koledar/data";
import { navigation } from "@/lib/routes";
import { makeUser, resetDb } from "@/test/db";
import KoledarPage from "./page";

const PDF = `file-${"a".repeat(40)}-pdf`;
const render = async (q: Record<string, string> = {}) => renderToStaticMarkup(await KoledarPage({ searchParams: Promise.resolve(q) }));
const rows = (html: string) => (html.match(/<li><a [^>]*href="\/dogodki\//g) ?? []).length;

/** PRD §10: 14 events in 2026/27 (4 advent, 1 oratorij), 3 in 2025/26, 1 birma event (hidden while Birma letos is off). */
async function seed() {
  const ev = (title: string, date: string, season: string | null = null) => ({ title, date, time: "18:00", place: "Župnišče", season });
  await db.insert(schema.events).values([
    ev("Začetek veroučnega leta", "2026-09-13"),
    ev("Žegnanje sv. Križ", "2026-09-14"),
    ev("Rožnovenska pobožnost", "2026-10-04"),
    ev("Molitev za rajne", "2026-11-01"),
    ev("Adventni venček", "2026-11-28", "advent"),
    ev("Svitna", "2026-12-07", "advent"),
    ev("Adventna duhovna obnova", "2026-12-12", "advent"),
    ev("Spokorno bogoslužje", "2026-12-20", "advent"),
    ev("Polnočnica", "2026-12-24"),
    ev("Blagoslov vode", "2027-01-06"),
    ev("Svečnica", "2027-02-02"),
    ev("Velikonočni blagoslov jedil", "2027-03-27"),
    ev("Prvo sveto obhajilo", "2027-05-16"),
    ev("Oratorij 2027", "2027-07-05", "oratorij"),
    ev("Sveta birma", "2027-05-23"),
    ev("Oratorij 2026", "2026-07-06", "oratorij"),
    ev("Romanje", "2026-06-13"),
    ev("Žegnanje 2025", "2025-09-14"),
  ]);
}

beforeEach(async () => {
  setNow("2026-12-02T10:00:00+01:00");
  await resetDb();
});
afterAll(() => setNow(process.env.TEST_NOW!));

describe("/koledar [db]", () => {
  it("lists the 14 events of 2026/27 by month, September to August; ?leto=2025-26 shows 3", async () => {
    await seed();
    const k = await getKoledar();
    expect(k.year.label).toBe("2026/27");
    expect(k.count).toBe(14);
    expect(k.months.map((m) => m.key)[0]).toBe("2026-09");
    expect(k.months.map((m) => m.key)[11]).toBe("2027-08");
    const html = await render();
    expect(rows(html)).toBe(14);
    expect(html.indexOf("September 2026")).toBeLessThan(html.indexOf("Julij 2027"));
    expect(html).not.toContain("Sveta birma");
    expect((await getKoledar("2025-26")).count).toBe(3);
    expect(rows(await render({ leto: "2025-26" }))).toBe(3);
  });

  it("an invalid ?leto falls back to the current year; an empty year says so", async () => {
    await seed();
    expect((await getKoledar("nekaj")).year.label).toBe("2026/27");
    expect(await render({ leto: "2030-31" })).toContain("V tem letu še ni dogodkov.");
  });

  it("season badges; in Advent the »Adventni koledar« link filters to its 4 events", async () => {
    await seed();
    const html = await render();
    expect((html.match(/>Advent</g) ?? []).length).toBe(4);
    expect((html.match(/>Oratorij</g) ?? []).length).toBe(1);
    expect(html).toMatch(/href="\/koledar\?leto=2026-27&amp;sezona=advent"[^>]*>(<span>)?Adventni koledar/);
    expect(html).not.toContain("Oratorijski koledar");
    const advent = await getKoledar("2026-27", "advent");
    expect(advent.count).toBe(4);
    expect(rows(await render({ leto: "2026-27", sezona: "advent" }))).toBe(4);
    // Outside Advent no link, but the filter still works.
    setNow("2027-01-10T10:00:00+01:00");
    expect(await render()).not.toContain("Adventni koledar</");
  });

  it("calendar.setPdf: »Prenesi letni koledar (PDF)« appears; history and undo", async () => {
    await seed();
    const owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
    await db.insert(schema.media).values({ id: PDF, kind: "file", path: "media/k.pdf", mime: "application/pdf", size: 10, sha256: "0".repeat(64), filename: "koledar-2026-27.pdf" });
    expect(await render()).not.toContain("Prenesi letni koledar (PDF)");
    const r = await perform(owner, "calendar.setPdf", { year: "2026-27", fileId: PDF });
    expect(r.status).toBe("applied");
    const html = await render();
    expect(html).toContain("Prenesi letni koledar (PDF)");
    expect(html).toContain(`/media/files/`);
    expect((await getKoledar("2025-26")).pdf).toBeNull();
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "calendar.setPdf"));
    expect(h.label).toBe("Letni koledar 2026/27: PDF dodan");
    if (r.status !== "applied") throw new Error();
    await undo(owner, r.historyId);
    expect(await render()).not.toContain("Prenesi letni koledar (PDF)");
    await expect(perform(owner, "calendar.setPdf", { year: "2026-27", fileId: `file-${"b".repeat(40)}-pdf` })).rejects.toThrow("Te datoteke ni");
  });

  it("links /koledar.ics and /dogodki; the nav and the footer link /koledar; the homepage links Advent", async () => {
    await seed();
    const html = await render();
    expect(html).toContain("webcal://");
    expect(html).toContain("/koledar.ics");
    expect(html).toContain('href="/dogodki"');
    expect(JSON.stringify(navigation)).toContain('"/koledar"');
    const { FOOTER_LINKS } = await import("@/components/layout/Footer");
    expect(FOOTER_LINKS.map((l) => l.href)).toContain("/koledar");
    const { ThisWeek } = await import("@/components/home/ThisWeek");
    const { seasonsNow } = await import("@/lib/koledar/data");
    expect(await seasonsNow()).toEqual(["advent"]);
    const tile = renderToStaticMarkup(<ThisWeek date="2026-12-02" liturgy={null} event={null} bulletin={null} week={[]} seasons={await seasonsNow()} />);
    expect(tile).toMatch(/href="\/koledar\?sezona=advent"[^>]*>Adventni koledar/);
  });
});
