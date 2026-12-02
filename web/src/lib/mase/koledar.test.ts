import { and, asc, eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { db, schema } from "@/db";
import { loadActor } from "@/lib/admin/actor";
import { perform, undo } from "@/lib/admin/engine";
import type { Actor } from "@/lib/admin/sections";
import { resetDb } from "@/test/db";
import { seedParish } from "@/test/seed";
import { parseKoledar, planKoledar, splitIntentions } from "./koledar";

/** A workbook shaped like the parish's Koledar.xlsx: sheet "Nameni", header on row 2. TEST_NOW is Tue 27. 10. 2026. */
function workbook(rows: string[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Koledar"]]), "Koledar");
  const head = ["", "", "", "Datum", "Dan", "God", "Praznik:", "Sp. Pirniče", "Zg. Pirniče", "Drugo", "Št."];
  const sheet = [["Prvi dan leta:", "1/1/26"], head, ...rows.map(([date, sp, zg, other]) => ["", "", "1", date, "", "", "", sp ?? "", zg ?? "", other ?? "", ""])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheet), "Nameni");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

const FILE = () =>
  workbook([
    ["26.10.2026", "+ Včerajšnji"], // past
    ["28.10.2026", "", "+ Mimi Bračko & + Angelca Trstenjak, 30. dan"], // Wed, Marijina 18.30
    ["29.10.2026", "+ Brez maše"], // Thu: no Mass at Sv. Križ
    ["30.10.2026", "V zahvalo za zdravje", "", "+ Fani Petač, pogreb"], // Fri, Sv. Križ 18.30
    ["01.11.2026", "Za farane", "++ Lovro in Francka Bogataj"], // Sun, Sv. Križ 8.00 and Marijina 10.00
  ]);

let blaz: Actor, marta: Actor;

async function intentionsOn(date: string, slug: string) {
  const [church] = await db.select().from(schema.churches).where(eq(schema.churches.slug, slug));
  const masses = await db.select().from(schema.masses).where(and(eq(schema.masses.date, date), eq(schema.masses.churchId, church.id)));
  if (!masses.length) return [];
  const rows = await db
    .select()
    .from(schema.intentions)
    .where(inArray(schema.intentions.massId, masses.map((m) => m.id)))
    .orderBy(asc(schema.intentions.position));
  return rows.map((r) => `${r.kind}:${r.text}`);
}

describe("Koledar.xlsx import", () => {
  beforeEach(async () => {
    await resetDb();
    await seedParish(db);
    [blaz, marta] = (await Promise.all(["blaz", "marta"].map((id) => loadActor(db, id)))) as Actor[];
  });

  it("splits a cell on & and reads + as deceased", () => {
    expect(splitIntentions("+ Francka  in ++ iz druž. Kadivec & + Milan Martinčič, 7. dan")).toEqual([
      { text: "Francka in ++ iz druž. Kadivec", kind: "deceased" },
      { text: "Milan Martinčič, 7. dan", kind: "deceased" },
    ]);
    expect(splitIntentions("++ Tončka in Irena Novak")).toEqual([{ text: "Tončka in Irena Novak", kind: "deceased" }]);
    expect(splitIntentions("Za farane")).toEqual([{ text: "Za farane", kind: "other" }]);
    expect(splitIntentions("V zahvalo za zdravje")).toEqual([{ text: "V zahvalo za zdravje", kind: "thanksgiving" }]);
  });

  it("reads the Nameni sheet and refuses other files", () => {
    const p = parseKoledar(FILE());
    expect(p.days.map((d) => `${d.date} ${d.place}`)).toEqual([
      "2026-10-26 Sp. Pirniče",
      "2026-10-28 Zg. Pirniče",
      "2026-10-29 Sp. Pirniče",
      "2026-10-30 Sp. Pirniče",
      "2026-11-01 Sp. Pirniče",
      "2026-11-01 Zg. Pirniče",
    ]);
    expect(p.other).toEqual([{ date: "2026-10-30", text: "+ Fani Petač, pogreb" }]);
    const other = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(other, XLSX.utils.aoa_to_sheet([["a"]]), "List1");
    expect(() => parseKoledar(new Uint8Array(XLSX.write(other, { type: "array", bookType: "xlsx" })))).toThrow("V datoteki ni lista »Nameni«");
  });

  it("plans, imports through the engine, is idempotent and undoable", async () => {
    const before = await intentionsOn("2026-11-01", "sv-kriz");
    const before28 = await intentionsOn("2026-10-28", "marijino-vnebovzetje");
    const plan = await planKoledar(parseKoledar(FILE()));
    expect(plan.past).toBe(1);
    expect(plan.noMass).toMatchObject([{ date: "2026-10-29", place: "Sp. Pirniče", text: "Brez maše" }]);
    expect(plan.other).toMatchObject([{ date: "2026-10-30", text: "+ Fani Petač, pogreb" }]);
    expect(plan.changes.map((c) => `${c.date} ${c.time} ${c.church}`)).toEqual([
      "2026-10-28 18.30 Marijina cerkev",
      "2026-10-30 18.30 Sv. Križ",
      "2026-11-01 8.00 Sv. Križ",
      "2026-11-01 10.00 Marijina cerkev",
    ]);

    const res = await perform(blaz, "intentions.import", { items: plan.changes.map((c) => ({ massId: c.massId, intentions: c.intentions })) });
    expect(res.status).toBe("applied");
    expect(await intentionsOn("2026-10-28", "marijino-vnebovzetje")).toEqual(["deceased:Mimi Bračko", "deceased:Angelca Trstenjak, 30. dan"]);
    expect(await intentionsOn("2026-10-30", "sv-kriz")).toEqual(["thanksgiving:V zahvalo za zdravje"]);
    // The workbook is the source for that day: what was there before is replaced.
    expect(await intentionsOn("2026-11-01", "sv-kriz")).toEqual(["other:Za farane"]);

    const again = await planKoledar(parseKoledar(FILE()));
    expect(again.changes).toEqual([]);
    expect(again.same).toBe(4);

    await undo(blaz, (res as { historyId: number }).historyId);
    expect(await intentionsOn("2026-10-28", "marijino-vnebovzetje")).toEqual(before28);
    expect(await intentionsOn("2026-11-01", "sv-kriz")).toEqual(before);
  });

  it("a helper who needs approval sends the import to the priest", async () => {
    const before28 = await intentionsOn("2026-10-28", "marijino-vnebovzetje");
    const plan = await planKoledar(parseKoledar(FILE()));
    const res = await perform(marta, "intentions.import", { items: plan.changes.map((c) => ({ massId: c.massId, intentions: c.intentions })) });
    expect(res.status).toBe("pending");
    expect(await intentionsOn("2026-10-28", "marijino-vnebovzetje")).toEqual(before28);
  });
});
