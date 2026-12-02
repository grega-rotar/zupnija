/**
 * US-011: /zupnija follows the parish's old "about" page (tasks/old-site-o-zupniji.md,
 * captured from pirnice.si/zupnija-pirnice): the same sections in the same order
 * and the same text, with only typographic fixes. The text is the page
 * document's (editable), set by migration 0016 with a history row.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { prerender } from "react-dom/static";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { perform, undo } from "@/lib/admin/registry";
import { makeUser, resetDb } from "@/test/db";
import exportFixture from "@/test/fixtures/sanity-export.json";
import { importContent } from "../../../../scripts/import-sanity-content-lib.mjs";
import ParishPage from "./page";

const ROOT = path.resolve(__dirname, "../../../../..");
const pg = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
afterAll(() => pg.end());

/** The old page: the paragraphs under "## Župnija Pirniče", then the signature and the date. */
function oldPage() {
  const md = readFileSync(path.join(ROOT, "tasks/old-site-o-zupniji.md"), "utf8");
  const body = md.split("## Župnija Pirniče")[1].split("There are no links inside the content text.")[0];
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith("[image"))
    .map((p) => p.replace(/^\*(.*)\*$/, "$1"));
}

/** Typographic fixes only: Slovenian quotes, the ellipsis, spaces; and US-001's "Zavrh". */
const norm = (s: string) =>
  s
    .replace(/“([^”]*)”/g, "»$1«")
    .replace(/"([^"]*)"/g, "»$1«")
    .replace(/\.\.\./g, "…")
    .replace(/Zavrh pod Šmarno goro/g, "Zavrh")
    .replace(/\s+/g, " ")
    .trim();
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
/** The page's HTML; prerender waits for anything that suspends. */
async function html(): Promise<string> {
  const { prelude } = await prerender(await ParishPage());
  return new Response(prelude).text();
}
const migrate = async () => {
  const file = readFileSync(path.resolve(__dirname, "../../../../drizzle/0016_o_zupniji_old_site.sql"), "utf8");
  for (const stmt of file.split("--> statement-breakpoint")) if (stmt.replace(/--.*$/gm, "").trim()) await db.execute(sql.raw(stmt));
};

beforeEach(async () => {
  await resetDb();
  await importContent(pg, exportFixture as never, { store: async (a: { size?: number }) => ({ sha256: "0".repeat(64), size: a.size ?? 0 }) });
});

describe("O župniji like the old site [db]", () => {
  it("the same sections in the same order, the same text (typographic fixes only)", async () => {
    await migrate();
    const page = norm(text(await html()));
    const old = oldPage();
    expect(old).toHaveLength(5); // three paragraphs, the signature, the date
    let at = page.indexOf("Župnija Pirniče", page.indexOf("O župniji"));
    expect(at).toBeGreaterThan(-1);
    const report: string[] = [];
    for (const p of old) {
      const i = page.indexOf(norm(p), at);
      report.push(`${i > at ? "ujema se" : "razlika"}: ${p.slice(0, 50)}…`);
      expect(i, p).toBeGreaterThan(at);
      at = i;
    }
    console.info(`O župniji, primerjava s staro stranjo:\n${report.join("\n")}`);
    expect(page).not.toMatch(/Šmarno/);
    // The photos beside paragraphs two and three are the church documents'.
    const markup = await html();
    expect(markup).toContain("Zgornje Pirniče z Marijino cerkvijo");
    expect(markup).toContain("Cerkev Povišanja svetega Križa v Spodnjih Pirničah");
  });

  it("the text comes from the page document, not the code; editable, and the migration is undoable", async () => {
    const source = readFileSync(path.join(__dirname, "page.tsx"), "utf8");
    expect(source).not.toContain("Po drugi svetovni vojni");
    await migrate();
    const [h] = await db.select().from(schema.history);
    expect(h).toMatchObject({ action: "content.save", label: "Sprememba: O župniji" });
    // Running it again changes nothing.
    await migrate();
    expect(await db.select().from(schema.history)).toHaveLength(1);
    // The owner can undo it: the imported text is back.
    const owner = await makeUser("blaz", { isOwner: true, requiresApproval: false });
    await undo(owner, h.id);
    expect(text(await html())).toContain("Mlada župnija");
    // And edit it in the editor like any page.
    const [row] = await db.select().from(schema.content).where(eq(schema.content.id, "page-o-zupniji"));
    const data = { ...row.data, sections: [{ _key: "x", _type: "sectionRichText", title: "Novo", body: [{ _key: "b", _type: "block", style: "normal", markDefs: [], children: [{ _key: "s", _type: "span", marks: [], text: "Besedilo iz urejevalnika." }] }] }] };
    expect((await perform(owner, "content.save", { id: "page-o-zupniji", type: "page", data })).status).toBe("applied");
    expect(text(await html())).toContain("Besedilo iz urejevalnika.");
  });
});
