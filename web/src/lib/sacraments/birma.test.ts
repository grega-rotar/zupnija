/**
 * US-009: birma only in the years it takes place. "Birma letos"
 * (settings.birma, default off) hides the Birma tab, birma events, birma
 * search hits and the birma Verouk group; switching it on shows them again,
 * unchanged. History, undo and approval as for every engine action.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { eventSlug, getEvent, getEventsInRange, getUpcomingEvents } from "@/lib/data/events";
import { getCatechesisGroups } from "@/lib/data/verouk";
import { search } from "@/sanity/data";
import { makeUser, resetDb } from "@/test/db";
import type { Actor } from "@/lib/admin/sections";
import { getBirmaThisYear } from "./birma";
import { SACRAMENT_TABS, tabFromHash, visibleTabs } from "./tabs";

let owner: Actor;
let birmaEventId = 0;

beforeEach(async () => {
  await resetDb();
  owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
  const ev = await db
    .insert(schema.events)
    .values([
      { title: "Sveta birma", date: "2026-11-15", time: "10:00", place: "Marijina cerkev" },
      { title: "Srečanje staršev birmancev", date: "2026-11-13", time: "19:00", place: "Župnišče" },
      { title: "Molitev za rajne", date: "2026-11-01", time: "14:00", place: "Pokopališče" },
    ])
    .returning();
  birmaEventId = ev[0].id;
  await db.insert(schema.catechesisGroups).values([
    { name: "1.–3. razred", weekday: 2, time: "16:00", place: "Učilnica", position: 1 },
    { name: "9. razred, birmanci", weekday: 5, time: "17:30", place: "Pevska soba v župnišču", position: 2 },
  ]);
  await db.insert(schema.content).values([
    { id: "a1", type: "article", slug: "priprava-na-birmo", data: { _id: "a1", _type: "article", title: "Priprava na birmo", slug: { current: "priprava-na-birmo" }, excerpt: "Birma bo maja." } },
    { id: "a2", type: "article", slug: "oratorij", data: { _id: "a2", _type: "article", title: "Oratorij", slug: { current: "oratorij" }, excerpt: "Birma ni tema tega zapisa? Pač: oratorij." } },
  ]);
});

const titles = (xs: { title: string | null }[]) => xs.map((x) => x.title);

describe("Birma letos [db]", () => {
  it("defaults to off: nothing about birma is public; the content stays", async () => {
    expect(await getBirmaThisYear()).toBe(false);
    expect(titles(await getUpcomingEvents())).toEqual(["Molitev za rajne"]);
    expect(titles(await getEventsInRange("2026-11-01", "2026-11-30"))).toEqual(["Molitev za rajne"]);
    expect(await getEvent(eventSlug(birmaEventId, "Sveta birma"))).toBeNull();
    expect((await getCatechesisGroups()).map((g) => g.title)).toEqual(["1.–3. razred"]);
    expect(await search("birmo")).toEqual([]);
    expect(visibleTabs(SACRAMENT_TABS, false).map((t) => t.key)).not.toContain("birma");
    expect(tabFromHash("#birma", visibleTabs(SACRAMENT_TABS, false).map((t) => t.key))).toBe("krst");
    // Still in the database for the editor.
    expect(await db.select().from(schema.events)).toHaveLength(3);
  });

  it("on: everything shows again, unchanged; in history and undoable", async () => {
    const r = await perform(owner, "settings.birma", { on: true });
    expect(r.status).toBe("applied");
    expect(await getBirmaThisYear()).toBe(true);
    expect(titles(await getUpcomingEvents())).toEqual(["Molitev za rajne", "Srečanje staršev birmancev", "Sveta birma"]);
    expect((await getEvent(eventSlug(birmaEventId, "Sveta birma")))?.title).toBe("Sveta birma");
    expect((await getCatechesisGroups()).map((g) => g.title)).toEqual(["1.–3. razred", "9. razred, birmanci"]);
    expect(titles(await search("birmo"))).toEqual(["Priprava na birmo"]);
    expect(visibleTabs(SACRAMENT_TABS, true)).toHaveLength(SACRAMENT_TABS.length);
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "settings.birma"));
    expect(h.label).toBe("Birma letos: vključeno");
    if (r.status !== "applied") throw new Error();
    await undo(owner, r.historyId);
    expect(await getBirmaThisYear()).toBe(false);
  });

  it("a helper's switch waits for the priest", async () => {
    const helper = await makeUser("marta", { sections: ["zupnija"], requiresApproval: true });
    expect((await perform(helper, "settings.birma", { on: true })).status).toBe("pending");
    expect(await getBirmaThisYear()).toBe(false);
  });
});
