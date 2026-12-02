/**
 * The December 2026 meeting's test data (PRD tasks/prd-meeting-fixes-dec-2026.md
 * §10), on top of seedParish and an imported content dataset: the dev seed for
 * the browser checks (scripts/seed-meeting.ts). Clock: 2026-12-02 10:00.
 *
 * Imports the schema directly (not "@/db") so plain tsx scripts can run it.
 */
import { eq, sql } from "drizzle-orm";
import type { Db, Tx } from "@/db";
import * as schema from "@/db/schema";
import type { SeededParish } from "./seed";

const at = (iso: string) => new Date(iso);
const ref = (id: string, key?: string) => ({ _type: "reference", _ref: id, ...(key ? { _key: key } : {}) });
const block = (t: string) => [{ _type: "block", _key: "b1", style: "normal", markDefs: [], children: [{ _type: "span", _key: "s1", text: t, marks: [] }] }];

export async function seedMeeting(dbx: Db | Tx, s: SeededParish): Promise<void> {
  const { marija, kriz, tomaz } = s.churches;

  // ── Masses: Wed 2 – Sun 6 December (US-004) and Mon 7 – Sun 13 (the weekly mail) ──
  const ms = await dbx
    .insert(schema.masses)
    .values([
      { date: "2026-12-02", time: "18:00", churchId: marija, source: "manual" },
      { date: "2026-12-05", time: "18:00", churchId: kriz, source: "manual" },
      { date: "2026-12-10", time: "17:00", churchId: tomaz, source: "manual" },
    ])
    .onConflictDoNothing()
    .returning();
  const tomazMass = ms.find((m) => m.churchId === tomaz);
  // One intention at sv. Tomaž that must never be public (US-014).
  if (tomazMass) await dbx.insert(schema.intentions).values({ massId: tomazMass.id, kind: "deceased", text: "Test Tomaž" });

  // ── Subscribers: 3 monthly, 2 weekly, 1 both (active), 1 pending ──
  const t0 = at("2026-11-01T10:00:00+01:00");
  const sub = (email: string, m: boolean, w: boolean, status: "active" | "pending" = "active") => ({ email, token: `dev-${email}`, status, consentAt: t0, confirmedAt: status === "active" ? t0 : null, wantsMonthly: m, wantsWeekly: w });
  await dbx.insert(schema.newsletterSubscribers).values([
    sub("mesecna1@example.com", true, false),
    sub("mesecna2@example.com", true, false),
    sub("mesecna3@example.com", true, false),
    sub("tedenska1@example.com", false, true),
    sub("tedenska2@example.com", false, true),
    sub("oboje@example.com", true, true),
    sub("caka@example.com", true, false, "pending"),
  ]);

  // ── Bulletins: December (live) and January (published, live on 27 December 06:00) ──
  const live = at("2026-11-29T06:00:00+01:00");
  const [dec] = await dbx
    .insert(schema.bulletins)
    .values({ periodStart: "2026-12-01", periodEnd: "2026-12-31", title: "December 2026", status: "published", publishedAt: at("2026-11-20T18:00:00+01:00"), goLiveAt: live, mailedAt: live, publishedBy: "blaz" })
    .returning();
  await dbx.insert(schema.bulletinNotices).values([
    { bulletinId: dec.id, position: 0, text: "Svitne maše so v adventu ob delavnikih ob 6.30." },
    { bulletinId: dec.id, position: 1, text: "Spovedovanje pred božičem bo v soboto, 19. decembra, od 9. do 11. ure." },
  ]);
  await dbx.insert(schema.bulletins).values({ periodStart: "2027-01-01", periodEnd: "2027-01-31", title: "Januar 2027", status: "published", publishedAt: at("2026-12-01T18:00:00+01:00"), goLiveAt: at("2026-12-27T06:00:00+01:00"), publishedBy: "blaz" });

  // ── Events: 14 in 2026/27 (4 advent, Oratorij 2027 with signups), 3 in 2025/26, 1 birma ──
  const ev = (title: string, date: string, time = "18:00", season: string | null = null, extra: Partial<typeof schema.events.$inferInsert> = {}) => ({ title, date, time, place: "Župnišče", season, createdBy: "blaz", ...extra });
  await dbx.delete(schema.events);
  await dbx.insert(schema.events).values([
    ev("Začetek veroučnega leta", "2026-09-13", "10:00"),
    ev("Žegnanje pri Sv. Križu", "2026-09-14", "10:00"),
    ev("Rožnovenska pobožnost", "2026-10-04"),
    ev("Molitev za rajne na pokopališču", "2026-11-01", "14:00"),
    ev("Blagoslov adventnih venčkov", "2026-11-28", "18:30", "advent", { onFrontPage: true }),
    ev("Svitna sveta maša", "2026-12-07", "06:30", "advent"),
    ev("Adventna duhovna obnova", "2026-12-12", "09:00", "advent", { onFrontPage: true }),
    ev("Spokorno bogoslužje pred božičem", "2026-12-19", "09:00", "advent"),
    ev("Polnočnica", "2026-12-24", "23:00"),
    ev("Blagoslov vode", "2027-01-06", "10:00"),
    ev("Svečnica", "2027-02-02"),
    ev("Blagoslov velikonočnih jedil", "2027-03-27", "15:00"),
    ev("Prvo sveto obhajilo", "2027-05-16", "10:00"),
    ev("Oratorij 2027", "2027-07-05", "08:00", "oratorij", { signupOpen: true, signupDeadline: "2027-06-30", description: "Teden igre, molitve in delavnic za otroke od 1. razreda dalje." }),
    ev("Sveta birma", "2027-05-23", "10:00"),
    ev("Oratorij 2026", "2026-07-06", "08:00", "oratorij"),
    ev("Romanje na Brezje", "2026-06-13", "07:00"),
    ev("Žegnanje 2025", "2025-09-14", "10:00"),
  ]);

  // ── The 9th grade (US-008: migration 0014 moves it to the Pevska soba) ──
  await dbx.insert(schema.catechesisGroups).values({ name: "9. razred", weekday: 4, time: "17:00", place: "Mežnarija v Spodnjih Pirničah", kids: 9, position: 4 });

  // ── Website content (the imported dataset) ──
  const c = schema.content;
  const settings = (await dbx.select().from(c).where(eq(c.id, "settings")))[0];
  if (settings) await dbx.update(c).set({ data: { ...settings.data, contactFormRecipient: "zupnija@example.com" } }).where(eq(c.id, "settings"));
  // People (US-013): the priest shows everything; Marija Kos hides her e-mail.
  await dbx.execute(sql`update content set data = data || '{"showPhoto": true, "showEmail": true, "showPhone": true}' where id = 'person-blaz-jezersek'`);
  await dbx.insert(c).values({
    id: "person-marija-kos",
    type: "person",
    slug: "marija-kos",
    sort: 20,
    data: { _id: "person-marija-kos", _type: "person", name: "Marija Kos", slug: { _type: "slug", current: "marija-kos" }, role: "other", roleTitle: "članica ŽGS", email: "marija@example.com", phone: "041 222 333", showEmail: false, showPhone: true, showPhoto: false },
  });
  // Councils (US-012): ŽGS with members; ŽPS gets its category from migration 0017.
  await dbx.insert(c).values({
    id: "group-zgs",
    type: "parishGroup",
    slug: "zupnijski-gospodarski-svet",
    sort: 2,
    data: {
      _id: "group-zgs",
      _type: "parishGroup",
      title: "Župnijski gospodarski svet",
      slug: { _type: "slug", current: "zupnijski-gospodarski-svet" },
      summary: "Skrbi za premoženje in gospodarjenje župnije.",
      category: "sveti",
      icon: "zupnijski-pastoralni-svet",
      hideJoin: true,
      meetingsTitle: "Seje",
      members: [
        { _key: "m1", _type: "groupMember", person: ref("person-marija-kos", "r1"), role: "predsednica" },
        { _key: "m2", _type: "groupMember", person: ref("person-blaz-jezersek", "r2"), role: "župnik" },
      ],
    },
  });
  // Verouk documents (US-008): the imported prijavnica plus two others.
  const pdfs = (await dbx.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.mime, "application/pdf"))).map((m) => m.id);
  if (pdfs.length) {
    const doc = (id: string, title: string, file: string) => ({
      id,
      type: "parishDocument",
      data: { _id: id, _type: "parishDocument", title, category: "catechesis", date: "2026-09-01", description: title, file: { _type: "file", asset: ref(file) } },
    });
    await dbx.insert(c).values([doc("doc-urnik-verouka", "Urnik verouka 2026/2027", pdfs[0]), doc("doc-pravila-verouka", "Pravila veroučne šole", pdfs[1] ?? pdfs[0])]);
    const page = (await dbx.select().from(c).where(eq(c.id, "catechesisPage")))[0];
    if (page) {
      const docs = ["doc-prijavnica-verouk-2025-2026", "doc-urnik-verouka", "doc-pravila-verouka"].map((id, i) => ref(id, `d${i}`));
      await dbx.update(c).set({ data: { ...page.data, documents: docs, enrollment: page.data.enrollment ?? block("Vpis poteka na spletu.") } }).where(eq(c.id, "catechesisPage"));
    }
  }
}
