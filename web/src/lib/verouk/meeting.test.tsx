/**
 * US-008: Verouk enrolment is online only. No enrolment form (prijavnica,
 * vpisnica) is listed on /verouk, /dokumenti or in search; the page's call to
 * action is "Vpis v verouk" → /verouk/vpis. The 9th grade meets in "Pevska
 * soba v župnišču", fixed through catechesisGroup.update (history, undo).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import CatechesisPage from "@/app/(site)/verouk/page";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { contentStore, readCatechesis, readDocuments, readSearch } from "@/lib/content/read";
import { makeUser, resetDb } from "@/test/db";

const file = (n: number) => `file-${String(n).repeat(40).slice(0, 40)}-pdf`;
const doc = (id: string, title: string, n: number) => ({
  id,
  type: "parishDocument",
  data: { _id: id, _type: "parishDocument", title, category: "catechesis", date: "2026-09-01", file: { _type: "file", asset: { _type: "reference", _ref: file(n) } } },
});

async function seedDocuments() {
  await db.insert(schema.media).values([1, 2, 3].map((n) => ({ id: file(n), kind: "file" as const, path: `media/${n}.pdf`, mime: "application/pdf", size: 100, sha256: "0".repeat(64), filename: `${n}.pdf` })));
  await db.insert(schema.content).values([
    doc("d-prijavnica", "Prijavnica za verouk (PDF)", 1),
    doc("d-urnik", "Urnik verouka 2026/2027", 2),
    doc("d-pravila", "Pravila veroučne šole", 3),
    {
      id: "catechesisPage",
      type: "catechesisPage",
      data: {
        _id: "catechesisPage",
        _type: "catechesisPage",
        title: "Verouk",
        schoolYear: "2026/2027",
        documents: ["d-prijavnica", "d-urnik", "d-pravila"].map((id, i) => ({ _type: "reference", _ref: id, _key: `k${i}` })),
      },
    },
  ]);
}

beforeEach(resetDb);

describe("no paper enrolment forms [db]", () => {
  it("/verouk and /dokumenti list 2 of the 3 Verouk documents; the prijavnica is in neither, nor in search", async () => {
    await seedDocuments();
    const store = await contentStore();
    expect(readCatechesis(store).page?.documents?.map((d) => d.title)).toEqual(["Urnik verouka 2026/2027", "Pravila veroučne šole"]);
    expect(readDocuments(store).map((d) => d.title).sort()).toEqual(["Pravila veroučne šole", "Urnik verouka 2026/2027"]);
    expect(readSearch(store, ["prijavnica*"])).toEqual([]);
    // Still in the editor.
    expect(await db.select().from(schema.content).where(eq(schema.content.id, "d-prijavnica"))).toHaveLength(1);
  });

  it("the page's primary call to action is »Vpis v verouk« → /verouk/vpis, with no PDF enrolment link", async () => {
    await seedDocuments();
    const html = renderToStaticMarkup(await CatechesisPage());
    const ctas = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>(?:<span>)?Vpis v verouk/g)].map((m) => m[1]);
    expect(ctas[0]).toBe("/verouk/vpis");
    expect(html).not.toMatch(/Prijavnica/i);
    expect(html).toContain("Urnik verouka 2026/2027");
  });
});

describe("the 9th grade's room [db]", () => {
  async function seedGroups() {
    return db
      .insert(schema.catechesisGroups)
      .values([
        { name: "7.–8. razred", weekday: 5, time: "17:30", place: "Veroučna učilnica v župnišču", position: 1 },
        { name: "9. razred, birmanci", weekday: 5, time: "18:30", place: "Mežnarija v Spodnjih Pirničah", position: 2 },
        { name: "7.–9. razred, oratorij", weekday: 6, time: "10:00", place: "Dvorana", position: 3 },
      ])
      .returning();
  }

  it("migration 0014: the 9th grade moves, in history, and the owner can undo it", async () => {
    const owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
    const groups = await seedGroups();
    await db.execute(sql.raw(readFileSync(path.resolve(__dirname, "../../../drizzle/0014_verouk_9th_grade_room.sql"), "utf8")));
    const rows = await db.select().from(schema.catechesisGroups).orderBy(schema.catechesisGroups.position);
    expect(rows.map((r) => r.place)).toEqual(["Veroučna učilnica v župnišču", "Pevska soba v župnišču", "Dvorana"]);
    const [h] = await db.select().from(schema.history);
    expect(h).toMatchObject({ action: "catechesisGroup.update", section: "verouk", label: "Verouk 9. razred, birmanci: prostor Pevska soba v župnišču" });
    // Run again: nothing more.
    await db.execute(sql.raw(readFileSync(path.resolve(__dirname, "../../../drizzle/0014_verouk_9th_grade_room.sql"), "utf8")));
    expect(await db.select().from(schema.history)).toHaveLength(1);
    await undo(owner, h.id);
    const [back] = await db.select().from(schema.catechesisGroups).where(eq(schema.catechesisGroups.id, groups[1].id));
    expect(back.place).toBe("Mežnarija v Spodnjih Pirničah");
  });

  it("catechesisGroup.update (editor and MCP): the room changes, recorded in history", async () => {
    const owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
    const [, g9] = await seedGroups();
    const r = await perform(owner, "catechesisGroup.update", { groupId: g9.id, place: "Pevska soba v župnišču" });
    expect(r.status).toBe("applied");
    const [row] = await db.select().from(schema.catechesisGroups).where(eq(schema.catechesisGroups.id, g9.id));
    expect(row.place).toBe("Pevska soba v župnišču");
    const [h] = await db.select().from(schema.history);
    expect(h.label).toBe("Verouk 9. razred, birmanci: prostor Pevska soba v župnišču");
    const helper = await makeUser("ana", { sections: ["verouk"], requiresApproval: true });
    expect((await perform(helper, "catechesisGroup.update", { groupId: g9.id, time: "18:00" })).status).toBe("pending");
    await expect(perform(helper, "catechesisGroup.update", { groupId: g9.id })).rejects.toThrow("Ni sprememb.");
  });
});
