/**
 * US-001: the site calls the parish only "Župnija Pirniče". No source file
 * (except tests and fixtures) says "pod Šmarno goro"; titles, og:site_name and
 * every mail's sender name end with the name.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildMetadata, organizationJsonLd } from "@/lib/seo";
import { mailFrom, PARISH_NAME, parishName } from "./name";

const SRC = path.resolve(__dirname, "../..");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) return /fixtures|__fixtures__/.test(f) ? [] : files(p);
    return /\.(tsx?|css|mjs|json)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
  });
}

describe("name [unit]", () => {
  it("no source file says »pod Šmarno goro«", () => {
    const hits = files(SRC).filter((f) => /pod Šmarno goro/i.test(readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(SRC, f))).toEqual([]);
  });

  it("parishName drops the phrase and falls back to Župnija Pirniče", () => {
    expect(parishName("Župnija Pirniče pod Šmarno goro")).toBe("Župnija Pirniče");
    expect(parishName(null)).toBe("Župnija Pirniče");
    expect(parishName("  ")).toBe("Župnija Pirniče");
    expect(parishName("Župnija Pirniče")).toBe(PARISH_NAME);
  });

  it("title, og:site_name and JSON-LD use the name", () => {
    const settings = { name: "Župnija Pirniče pod Šmarno goro" } as never;
    const m = buildMetadata({ settings, title: "Kontakt", path: "/kontakt" });
    expect(String(m.title)).toMatch(/Župnija Pirniče$/);
    expect((m.openGraph as { siteName: string }).siteName).toBe("Župnija Pirniče");
    expect(organizationJsonLd(settings).name).toBe("Župnija Pirniče");
    const home = buildMetadata({ settings: null, path: "/" });
    expect(home.title).toBe("Župnija Pirniče");
  });
});

describe("mail sender [db]", () => {
  const sent: { from: string; subject: string }[] = [];
  beforeEach(() => {
    sent.length = 0;
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const b = JSON.parse(init.body);
      sent.push({ from: b.from, subject: b.subject });
      return new Response("{}", { status: 200 });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("mailFrom names the parish, whatever CONTACT_FROM_EMAIL looks like", () => {
    expect(mailFrom("oznanila@zupnija-pirnice.si")).toBe("Župnija Pirniče <oznanila@zupnija-pirnice.si>");
    expect(mailFrom("Spletna stran <x@y.si>")).toBe("Župnija Pirniče <x@y.si>");
    expect(mailFrom(undefined)).toBe("Župnija Pirniče <spletna-stran@zupnija-pirnice.si>");
  });

  it("newsletter confirmation, newsletter and form mails are sent from »Župnija Pirniče«", async () => {
    const { sendMail } = await import("@/lib/mail");
    const { confirmMail, bulletinMail } = await import("@/lib/newsletter/content");
    await sendMail({ to: "a@example.com", ...confirmMail("https://x/potrdi") });
    await sendMail({
      to: "a@example.com",
      ...bulletinMail({ period: "december 2026", notices: [], events: [], pageUrl: "https://x/oznanila", pdfUrl: null }, "https://x/odjava"),
    });
    // A form's mail to the parish (lib/forms/parish.ts mailParish → sendMail).
    await sendMail({ to: "zupnija@example.com", subject: "[Spletna stran] Sporočilo", text: "Pozdravljeni", replyTo: "ana@example.com" });
    expect(sent).toHaveLength(3);
    for (const m of sent) {
      expect(m.from.replace(/\s*<[^>]+>$/, "")).toMatch(/Župnija Pirniče$/);
      expect(m.subject).not.toMatch(/Šmarno/);
    }
  });
});

describe("migration 0010 [db]", () => {
  it("removes the phrase from stored documents and keeps the rest", async () => {
    const { db, schema } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    const { resetDb } = await import("@/test/db");
    await resetDb();
    const doc = (id: string, type: string, data: Record<string, unknown>) => ({ id, type, data: { _id: id, _type: type, ...data } });
    await db.insert(schema.content).values([
      doc("settings", "settings", { name: "Župnija Pirniče", tagline: "Naša skupnost pod Šmarno goro.", seo: { description: "Svete maše in verouk v župniji Pirniče pod Šmarno goro." } }),
      doc("homePage", "homePage", { heroText: "Dobrodošli v župniji Pirniče pod Šmarno goro.", text: "Vikrče in Zavrh pod Šmarno goro. Svete maše" }),
      doc("page-o-zupniji", "page", { intro: "Župnija Pirniče leži pod Šmarno goro in povezuje vasi Verje" }),
    ]);
    const file = readFileSync(path.resolve(SRC, "../drizzle/0010_name_without_smarna.sql"), "utf8");
    await db.execute(sql.raw(file));
    const rows = await db.select().from(schema.content);
    const all = JSON.stringify(rows.map((r) => r.data));
    expect(all).not.toMatch(/Šmarno/);
    const by = Object.fromEntries(rows.map((r) => [r.id, r.data as Record<string, unknown>]));
    expect(by.settings.tagline).toBe("Naša župnijska skupnost.");
    expect(by.homePage.heroText).toBe("Dobrodošli v župniji Pirniče.");
    expect(by.homePage.text).toBe("Vikrče in Zavrh. Svete maše");
    expect(by["page-o-zupniji"].intro).toBe("Župnija Pirniče povezuje vasi Verje");
  });
});
