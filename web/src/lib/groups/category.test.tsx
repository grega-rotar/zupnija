/**
 * US-012: groups have a category; /zupnija lists the children's groups
 * ("Za otroke") and the councils ("Sveti in odbori"); /zupnija/skupine filters
 * by category; a council's page lists its members with their roles; a group
 * without its text shows only the summary, never the "vsebina" placeholder.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it } from "vitest";
import ParishPage from "@/app/(site)/zupnija/page";
import GroupsPage from "@/app/(site)/zupnija/skupine/page";
import GroupPage from "@/app/(site)/zupnija/skupine/[slug]/page";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { placeholderText } from "@/lib/content/fields";
import { makeUser, resetDb } from "@/test/db";
import type { Actor } from "@/lib/admin/sections";

const html = async (el: Promise<React.ReactElement>) => new Response((await prerender(await el)).prelude).text();
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const block = (t: string) => [{ _type: "block", _key: "b", style: "normal", markDefs: [], children: [{ _type: "span", _key: "s", text: t, marks: [] }] }];
const ref = (id: string, key: string) => ({ _type: "reference", _ref: id, _key: key });

let owner: Actor;
/** PRD §10: 3 children's groups, 2 councils, 4 others. */
async function seed() {
  const group = (slug: string, title: string, category: string | null, extra: Record<string, unknown> = {}, sort = 0) => ({
    id: `g-${slug}`,
    type: "parishGroup",
    slug,
    sort,
    data: { _id: `g-${slug}`, _type: "parishGroup", title, slug: { _type: "slug", current: slug }, summary: `${title} na kratko.`, ...(category ? { category } : {}), ...extra },
  });
  await db.insert(schema.content).values([
    { id: "p-marija", type: "person", slug: "marija-kos", data: { _id: "p-marija", _type: "person", name: "Marija Kos", role: "other", email: "marija@example.com" } },
    { id: "p-janez", type: "person", slug: "janez-novak", data: { _id: "p-janez", _type: "person", name: "Janez Novak", role: "other" } },
    group("ministranti", "Ministranti", "otroci", {}, 1),
    group("otroski-pevski-zbor", "Otroški pevski zbor", "otroci", {}, 2),
    group("oratorij", "Oratorij", "otroci", { description: placeholderText() }, 3),
    group("zupnijski-gospodarski-svet", "Župnijski gospodarski svet", "sveti", { members: [{ _key: "m1", _type: "groupMember", person: ref("p-marija", "r1"), role: "predsednica" }, { _key: "m2", _type: "groupMember", person: ref("p-janez", "r2"), role: "tajnik" }] }, 4),
    group("zupnijski-pastoralni-svet", "Župnijski pastoralni svet", "sveti", {}, 5),
    group("zupnijska-karitas", "Župnijska Karitas", "odrasli", { description: block("Karitas pomaga družinam v stiski.") }, 6),
    group("odrasli-pevski-zbor", "Odrasli pevski zbor", "odrasli", {}, 7),
    group("mladinska-skupina", "Mladinska skupina", "mladi", {}, 8),
    group("krasilci", "Krasilci", null, {}, 9),
  ]);
}

beforeEach(async () => {
  await resetDb();
  owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
  await seed();
});

const cardsIn = (h: string, category: string) => {
  const part = h.split(`data-category="${category}"`)[1]?.split("</ul>")[0] ?? "";
  return (part.match(/href="\/zupnija\/skupine\//g) ?? []).length;
};
const groupLinks = (h: string) => (h.match(/<li class="flex"><a [^>]*href="\/zupnija\/skupine\/[^"?]+"/g) ?? []).length;

describe("group categories [db]", () => {
  it("/zupnija: »Za otroke« with the 3 children's groups and »Sveti in odbori« with the 2 councils", async () => {
    const h = await html(ParishPage());
    expect(text(h)).toContain("Za otroke");
    expect(text(h)).toContain("Sveti in odbori");
    expect(cardsIn(h, "otroci")).toBe(3);
    expect(cardsIn(h, "sveti")).toBe(2);
  });

  it("/zupnija/skupine?kategorija=sveti shows 2 of the 9; an unknown category shows all", async () => {
    expect(groupLinks(await html(GroupsPage({ searchParams: Promise.resolve({}) })))).toBe(9);
    const sveti = await html(GroupsPage({ searchParams: Promise.resolve({ kategorija: "sveti" }) }));
    expect(groupLinks(sveti)).toBe(2);
    expect(text(sveti)).toContain("Župnijski gospodarski svet");
    expect(text(sveti)).not.toContain("Krasilci");
    expect(groupLinks(await html(GroupsPage({ searchParams: Promise.resolve({ kategorija: "nekaj" }) })))).toBe(9);
  });

  it("group.category changes it (history, undo); a group without one is »drugo«", async () => {
    const r = await perform(owner, "group.category", { id: "g-krasilci", category: "odrasli" });
    expect(r.status).toBe("applied");
    const [row] = await db.select().from(schema.content).where(eq(schema.content.id, "g-krasilci"));
    expect(row.data.category).toBe("odrasli");
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "group.category"));
    expect(h.label).toBe("Krasilci: Odrasli");
    if (r.status !== "applied") throw new Error();
    await undo(owner, r.historyId);
    const [back] = await db.select().from(schema.content).where(eq(schema.content.id, "g-krasilci"));
    expect(back.data.category).toBeUndefined();
    await expect(perform(owner, "group.category", { id: "g-krasilci", category: "nekaj" })).rejects.toThrow("Izberite vrsto");
  });

  it("a council's page lists its members, each with their role in the group", async () => {
    const t = text(await html(GroupPage({ params: Promise.resolve({ slug: "zupnijski-gospodarski-svet" }) })));
    expect(t).toContain("Člani");
    expect(t).toMatch(/Marija Kos predsednica/);
    expect(t).toMatch(/Janez Novak tajnik/);
  });

  it("no text yet: only the summary, never the »vsebina« placeholder", async () => {
    const t = text(await html(GroupPage({ params: Promise.resolve({ slug: "oratorij" }) })));
    expect(t).toContain("Oratorij na kratko.");
    expect(t).not.toMatch(/\bvsebina\b/);
    expect(text(await html(GroupPage({ params: Promise.resolve({ slug: "zupnijska-karitas" }) })))).toContain("Karitas pomaga družinam v stiski.");
  });

  it("migration 0017 starts the known groups in their category and keeps one already set", async () => {
    await db.execute(sql`update content set data = data - 'category' where type = 'parishGroup' and slug <> 'krasilci'`);
    await db.execute(sql`update content set data = data || '{"category":"mladi"}' where slug = 'ministranti'`);
    await db.execute(sql.raw(readFileSync(path.resolve(__dirname, "../../../drizzle/0017_group_categories.sql"), "utf8")));
    const rows = await db.select().from(schema.content).where(eq(schema.content.type, "parishGroup"));
    const by = Object.fromEntries(rows.map((r) => [r.slug, r.data.category]));
    expect(by).toMatchObject({ ministranti: "mladi", oratorij: "otroci", "zupnijski-gospodarski-svet": "sveti", "zupnijska-karitas": "odrasli", "mladinska-skupina": "mladi" });
    expect(by.krasilci).toBe("odrasli");
  });
});
