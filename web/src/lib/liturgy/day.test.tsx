/**
 * US-003: today's saint and the thought of the day, on the homepage tile
 * (ThisWeek) and on /berila, with the hozana source line; without
 * HOZANA_API_KEY too. Nothing renders when hozana has neither.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReadingsPage from "@/app/(site)/berila/page";
import { ThisWeek } from "@/components/home/ThisWeek";
import { setNow } from "@/lib/clock";
import { resetDb } from "@/test/db";
import fixture from "./__fixtures__/osnovni_podatki.json";
import { getLiturgicalDay } from "./day";
import { resetHozanaMemory } from "./hozana";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const tile = async (date: string) => text(renderToStaticMarkup(<ThisWeek date={date} liturgy={await getLiturgicalDay(date)} event={null} bulletin={null} week={[]} />));
const berila = async (datum: string) => text(renderToStaticMarkup(await ReadingsPage({ searchParams: Promise.resolve({ datum }) } as never)));

beforeEach(async () => {
  await resetDb();
  resetHozanaMemory();
  vi.stubEnv("HOZANA_API_KEY", "");
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(fixture), { status: 200 }));
  setNow("2026-10-28T10:00:00+01:00");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(() => setNow(process.env.TEST_NOW!));

describe("saint and thought [db]", () => {
  it("the homepage tile shows »Svetnik dneva« and »Misel dneva« with the source", async () => {
    const t = await tile("2026-10-28");
    expect(t).toContain("Svetnik dneva: Sv. Simon in Juda Tadej, apostola");
    expect(t).toMatch(/Misel dneva: »Poklical je k sebi svoje učence .*apostole\.«/);
    expect(t).toContain("Vir: hozana.si");
  });

  it("/berila shows them, the day and the hozana link, without the API key", async () => {
    const t = await berila("2026-10-28");
    expect(t).toContain("Svetnik dneva: Sv. Simon in Juda Tadej, apostola");
    expect(t).toMatch(/Misel dneva: »Poklical je k sebi/);
    expect(t).toContain("Vir: hozana.si");
    expect(t).toMatch(/na hozana.si/);
  });

  it("no saint that day: no empty label", async () => {
    setNow("2026-10-27T10:00:00+01:00");
    const t = await tile("2026-10-27");
    expect(t).toContain("Torek 30. tedna med letom");
    expect(t).not.toContain("Svetnik dneva");
  });

  it("hozana down and no bulletin: neither label, /berila still renders the link", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getLiturgicalDay("2026-10-28")).toBeNull();
    const t = await berila("2026-10-28");
    expect(t).not.toContain("Svetnik dneva");
    expect(t).not.toContain("Misel dneva");
    expect(t).toContain("hozana.si");
  });
});
