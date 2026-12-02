/**
 * US-013: a person's photo, e-mail and phone are public only when their flag
 * is on (showPhoto, showEmail, showPhone; default off). Name and role always
 * show. Marija Kos's hidden e-mail is in no public HTML.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it } from "vitest";
import ContactPage from "@/app/(site)/kontakt/page";
import ParishPage from "@/app/(site)/zupnija/page";
import PeoplePage from "@/app/(site)/zupnija/duhovniki/page";
import GroupPage from "@/app/(site)/zupnija/skupine/[slug]/page";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { contentStore, readPeople, readSettings } from "@/lib/content/read";
import { makeUser, resetDb } from "@/test/db";

const html = async (el: Promise<React.ReactElement>) => new Response((await prerender(await el)).prelude).text();
const IMG = `image-${"c".repeat(40)}-400x500-jpg`;
const ref = (id: string, key?: string) => ({ _type: "reference", _ref: id, ...(key ? { _key: key } : {}) });

async function seed() {
  await db.insert(schema.media).values({ id: IMG, kind: "image", path: "media/p.jpg", mime: "image/jpeg", size: 10, width: 400, height: 500, sha256: "0".repeat(64) });
  const photo = { _type: "imageWithAlt", alt: "Portret", asset: ref(IMG) };
  await db.insert(schema.content).values([
    {
      id: "settings",
      type: "settings",
      data: { _id: "settings", _type: "settings", name: "Župnija Pirniče", email: "zupnija@example.com", address: { street: "Zgornje Pirniče 74b", postalCode: "1215", city: "Medvode" }, pastor: ref("p-blaz") },
    },
    {
      id: "p-blaz",
      type: "person",
      slug: "blaz",
      sort: 1,
      data: { _id: "p-blaz", _type: "person", name: "msgr. dr. Blaž Jezeršek", role: "pastor", email: "zupnik@example.com", phone: "01 362 11 71", photo, showPhoto: true, showEmail: true, showPhone: true },
    },
    {
      id: "p-marija",
      type: "person",
      slug: "marija-kos",
      sort: 2,
      data: { _id: "p-marija", _type: "person", name: "Marija Kos", slug: { _type: "slug", current: "marija-kos" }, role: "catechist", email: "marija@example.com", phone: "041 111 222", photo, showEmail: false, showPhone: true },
    },
    {
      id: "g-zgs",
      type: "parishGroup",
      slug: "zupnijski-gospodarski-svet",
      data: { _id: "g-zgs", _type: "parishGroup", title: "Župnijski gospodarski svet", slug: { current: "zupnijski-gospodarski-svet" }, category: "sveti", contactPerson: ref("p-marija"), members: [{ _key: "m1", _type: "groupMember", person: ref("p-marija", "r1"), role: "predsednica" }] },
    },
  ]);
}

beforeEach(async () => {
  await resetDb();
  await seed();
});

describe("person visibility [db]", () => {
  it("the data layer drops what is not public; name and role stay", async () => {
    const people = readPeople(await contentStore());
    const marija = people.find((p) => p.name === "Marija Kos")!;
    expect(marija).toMatchObject({ name: "Marija Kos", role: "catechist", email: null, phone: "041 111 222", photo: null });
    expect(people.find((p) => p.role === "pastor")).toMatchObject({ email: "zupnik@example.com", phone: "01 362 11 71" });
    expect(people.find((p) => p.role === "pastor")?.photo).not.toBeNull();
    expect(readSettings(await contentStore())?.pastor?.email).toBe("zupnik@example.com");
  });

  it("marija@example.com is in no public HTML: /zupnija, /zupnija/duhovniki, /kontakt, the group page", async () => {
    const pages = [
      await html(ParishPage()),
      await html(PeoplePage()),
      await html(ContactPage()),
      await html(GroupPage({ params: Promise.resolve({ slug: "zupnijski-gospodarski-svet" }) })),
    ];
    for (const h of pages) expect(h).not.toContain("marija@example.com");
    expect(pages[1]).toContain("Marija Kos");
    expect(pages[1]).toContain("041 111 222");
    expect(pages[1]).toContain("zupnik@example.com");
    expect(pages[3]).toContain("Marija Kos");
    expect(pages[3]).toContain("predsednica");
  });

  it("person.visibility (and the form's switches through content.save) change it, in history", async () => {
    const owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
    const r = await perform(owner, "person.visibility", { id: "p-marija", email: true, photo: true });
    expect(r.status).toBe("applied");
    expect(await html(PeoplePage())).toContain("marija@example.com");
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "person.visibility"));
    expect(h.label).toBe("Marija Kos: slika javno, e-pošta javno");
    if (r.status !== "applied") throw new Error();
    await undo(owner, r.historyId);
    expect(await html(PeoplePage())).not.toContain("marija@example.com");
    const [row] = await db.select().from(schema.content).where(eq(schema.content.id, "p-marija"));
    expect((await perform(owner, "content.save", { id: "p-marija", type: "person", data: { ...row.data, showPhone: false } })).status).toBe("applied");
    expect(await html(PeoplePage())).not.toContain("041 111 222");
    await expect(perform(owner, "person.visibility", { id: "p-marija" })).rejects.toThrow("Ni sprememb.");
  });

  it("migration 0018 maps showContact to the new flags", async () => {
    await db.insert(schema.content).values([
      { id: "p-a", type: "person", data: { _id: "p-a", _type: "person", name: "A", showContact: true } },
      { id: "p-b", type: "person", data: { _id: "p-b", _type: "person", name: "B", showContact: false } },
      { id: "p-c", type: "person", data: { _id: "p-c", _type: "person", name: "C" } },
    ]);
    await db.execute(sql.raw(readFileSync(path.resolve(__dirname, "../../../drizzle/0018_person_visibility.sql"), "utf8")));
    const rows = Object.fromEntries((await db.select().from(schema.content).where(eq(schema.content.type, "person"))).map((r) => [r.id, r.data]));
    expect(rows["p-a"]).toMatchObject({ showEmail: true, showPhone: true, showPhoto: true });
    expect(rows["p-b"]).toMatchObject({ showEmail: false, showPhone: false, showPhoto: true });
    expect(rows["p-c"]).toMatchObject({ showEmail: true, showPhone: true });
    expect(rows["p-a"].showContact).toBeUndefined();
    // Already migrated (or set in the editor): left alone.
    expect(rows["p-marija"]).toMatchObject({ showEmail: false });
  });
});
