/**
 * US-004: every Mass the homepage lists up to Sunday names its church. The
 * "Danes" widget has today's Masses, the week tile tomorrow to Sunday (short
 * names from 0a6f5fe). TEST_NOW = Wed 2026-12-02 10:00.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { ThisWeek } from "@/components/home/ThisWeek";
import { TodayWidget } from "@/components/home/TodayWidget";
import { setNow } from "@/lib/clock";
import { getTodayBlock, tileChurch } from "@/lib/data/today";
import { resetDb } from "@/test/db";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeEach(async () => {
  setNow("2026-12-02T10:00:00+01:00");
  await resetDb();
  const [marija, kriz] = await db
    .insert(schema.churches)
    .values([
      { slug: "marijino-vnebovzetje", name: "Cerkev Marije Vnebovzete", shortName: "Marijina cerkev", position: 1 },
      { slug: "sv-kriz", name: "Cerkev sv. Križa", shortName: "Sv. Križ", position: 2 },
    ])
    .returning();
  await db.insert(schema.masses).values([
    { date: "2026-12-02", time: "18:00", churchId: marija.id, source: "manual" },
    { date: "2026-12-05", time: "18:00", churchId: kriz.id, source: "manual" },
    { date: "2026-12-06", time: "08:00", churchId: kriz.id, type: "sunday", source: "manual" },
    { date: "2026-12-06", time: "10:00", churchId: marija.id, type: "sunday", source: "manual" },
  ]);
});
afterAll(() => setNow(process.env.TEST_NOW!));

describe("church on every Mass [db]", () => {
  it("4 Masses up to Sunday, each with its church", async () => {
    const { block, week } = await getTodayBlock();
    // Today (Wednesday) in the widget.
    expect(block.today.map((m) => [m.label, m.church])).toEqual([["18.00", "Marijina cerkev"]]);
    expect(text(renderToStaticMarkup(<TodayWidget block={block} />))).toContain("Marijina cerkev");
    // Tomorrow to Sunday in the week tile: one row per Mass, each with a church.
    const html = renderToStaticMarkup(<ThisWeek date="2026-12-02" liturgy={null} event={null} bulletin={null} week={week} />);
    const rows = [...html.matchAll(/<span data-mass="">(.*?)<\/span><\/span>/g)].map((m) => text(m[1]).trim());
    expect(rows).toEqual(["18.00 Sv. Križ", "8.00 Sv. Križ", "10.00 Marijina"]);
    expect(block.today.length + rows.length).toBe(4);
  });

  it("a cancelled Mass keeps its church", async () => {
    await db.update(schema.masses).set({ status: "cancelled" });
    const { week } = await getTodayBlock();
    const html = renderToStaticMarkup(<ThisWeek date="2026-12-02" liturgy={null} event={null} bulletin={null} week={week} />);
    const rows = [...html.matchAll(/<span data-mass="">(.*?)<\/span><\/span>/g)].map((m) => text(m[1]).trim());
    expect(rows).toEqual(["18.00 odpade Sv. Križ", "8.00 odpade Sv. Križ", "10.00 odpade Marijina"]);
  });

  it("the tile's short name never ends up empty", () => {
    expect(tileChurch({ shortName: "Cerkev sv. Tomaža", name: "x" })).toBe("sv. Tomaža");
    expect(tileChurch({ shortName: "", name: "Cerkev sv. Tomaža" })).toBe("Cerkev sv. Tomaža");
    expect(tileChurch({ shortName: "Marijina cerkev" })).toBe("Marijina");
  });
});
