/**
 * Import of the parish's Excel workbook Koledar.xlsx (Maše in nameni → Uvoz).
 *
 * The workbook's sheet "Nameni" has one row per day with the intentions per
 * place: "Sp. Pirniče" (Sv. Križ), "Zg. Pirniče" (Marijina cerkev) and
 * "Drugo" (funerals, other churches; not imported, only listed). It has no
 * times: each place's intention goes on that church's Mass of the day from
 * the regular schedule. Several intentions in one cell are joined with "&".
 *
 *   parseKoledar(buffer)   → the days in the file
 *   planKoledar(days)      → per Mass: what is added and removed (ensures the Masses exist)
 *   intentions.import      → the engine action that applies a plan (history, undo, approval)
 *
 * Only today and later are imported; the workbook is the source for those
 * days, so intentions it does not have are removed from those Masses.
 */
import "server-only";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import * as XLSX from "xlsx";
import { z } from "zod";
import { db as defaultDb, schema, type Db, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { UserError } from "@/lib/admin/errors";
import { today } from "@/lib/clock";
import { ensureMasses } from "./ensure";
import { dayLabel, timeLabel, type IntentionKind } from "./format";
import { intentionPrefill } from "./requests";

/** Workbook column → church slug. */
export const PLACES = { "Sp. Pirniče": "sv-kriz", "Zg. Pirniče": "marijino-vnebovzetje" } as const;
type Place = keyof typeof PLACES;
const OTHER = "Drugo";

export type KoledarIntention = { text: string; kind: IntentionKind };
export type KoledarDay = { date: string; place: Place; intentions: KoledarIntention[] };
/** US-014: intentions for a church that takes none (a "Sv. Tomaž" column, or a cell naming sv. Tomaž). */
export type Refused = { date: string; place: string; text: string };
export type Parsed = { days: KoledarDay[]; other: { date: string; text: string }[]; refused?: Refused[] };

/** The import's warning for a skipped row (US-014). */
export const TOMAZ_WARNING = "Cerkev sv. Tomaža: mašni nameni se ne objavljajo";
const TOMAZ = /\bsv\.?\s*tomaž/i;

const MAX = 200;

/** "+ Mimi Bračko & ++ Ana in Anica Pustoslemšek" → two intentions; leading "+"/"++" become kind "deceased". */
export function splitIntentions(cell: string): KoledarIntention[] {
  return cell
    .split("&")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((s) => (/^[+†✝]/.test(s) ? { text: s.replace(/^[+†✝\s]+/, ""), kind: "deceased" as const } : intentionPrefill(s)));
}

/** "06.12.2026" → "2026-12-06"; anything else → null. */
function isoDate(v: unknown): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(v ?? "").trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** Read the "Nameni" sheet. Throws UserError when it is not the parish workbook. */
export function parseKoledar(data: ArrayBuffer | Uint8Array): Parsed {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, { type: "array", cellFormula: false, cellHTML: false });
  } catch {
    throw new UserError("Datoteke ni mogoče prebrati. Izberite Koledar.xlsx.");
  }
  const ws = wb.Sheets["Nameni"];
  if (!ws) throw new UserError("V datoteki ni lista »Nameni«. Izberite Koledar.xlsx.");
  const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: "" });

  const head = rows.findIndex((r) => r.includes("Datum") && r.includes("Sp. Pirniče") && r.includes("Zg. Pirniče"));
  if (head < 0) throw new UserError("Na listu »Nameni« ni stolpcev Datum, Sp. Pirniče in Zg. Pirniče.");
  const col = (name: string) => rows[head].indexOf(name);
  const dateCol = col("Datum");
  const otherCol = col(OTHER);

  const tomazCol = rows[head].findIndex((h) => /tomaž/i.test(String(h)));
  const out: Parsed = { days: [], other: [], refused: [] };
  for (const r of rows.slice(head + 1)) {
    const date = isoDate(r[dateCol]);
    if (!date) continue;
    for (const place of Object.keys(PLACES) as Place[]) {
      const cell = String(r[col(place)] ?? "").trim();
      if (!cell) continue;
      // US-014: an intention naming sv. Tomaž is never imported, whichever column it is in.
      if (TOMAZ.test(cell)) out.refused!.push({ date, place: "Sv. Tomaž", text: cell.replace(/\s+/g, " ") });
      else out.days.push({ date, place, intentions: splitIntentions(cell) });
    }
    const tomaz = tomazCol >= 0 ? String(r[tomazCol] ?? "").trim() : "";
    if (tomaz) out.refused!.push({ date, place: "Sv. Tomaž", text: tomaz.replace(/\s+/g, " ") });
    const other = otherCol >= 0 ? String(r[otherCol] ?? "").trim() : "";
    if (other && TOMAZ.test(other)) out.refused!.push({ date, place: "Sv. Tomaž", text: other.replace(/\s+/g, " ") });
    else if (other) out.other.push({ date, text: other.replace(/\s+/g, " ") });
  }
  return out;
}

// ── Plan ────────────────────────────────────────────────────────────────────
export type PlanItem = {
  massId: number;
  date: string;
  /** "nedelja, 6. december" */
  day: string;
  /** "10.00" */
  time: string;
  church: string;
  intentions: KoledarIntention[];
  add: KoledarIntention[];
  remove: { id: number; text: string; kind: IntentionKind }[];
};
export type Plan = {
  /** Masses whose intentions change. */
  changes: PlanItem[];
  /** Masses that already match the workbook. */
  same: number;
  /** A place has intentions on a day without a Mass in that church (or it is cancelled). */
  noMass: { date: string; day: string; place: string; text: string }[];
  /** "Drugo" column, from today on: not imported. */
  other: { date: string; day: string; text: string }[];
  /** Days before today in the file (not touched). */
  past: number;
  /** US-014: intentions for a church that takes none, skipped with `warning`. */
  skipped: { date: string; day: string; place: string; text: string; warning: string }[];
  tooLong: { date: string; text: string }[];
};

const same = (a: { text: string; kind: string }, b: { text: string; kind: string }) => a.kind === b.kind && a.text === b.text;

/** What the import would change, from today on. Creates the scheduled Masses it needs (not engine changes, as ensureMasses). */
export async function planKoledar(parsed: Parsed, dbx: Db = defaultDb): Promise<Plan> {
  const from = today();
  const future = parsed.days.filter((d) => d.date >= from);
  const plan: Plan = {
    changes: [],
    same: 0,
    noMass: [],
    other: parsed.other.filter((o) => o.date >= from).map((o) => ({ ...o, day: dayLabel(o.date) })),
    past: new Set(parsed.days.filter((d) => d.date < from).map((d) => d.date)).size,
    tooLong: [],
    skipped: (parsed.refused ?? []).filter((x) => x.date >= from).map((x) => ({ ...x, day: dayLabel(x.date), warning: TOMAZ_WARNING })),
  };
  if (plan.skipped.length) console.warn(`[koledar] ${TOMAZ_WARNING} (${plan.skipped.length})`);
  if (!future.length) return plan;

  const to = future.reduce((a, d) => (d.date > a ? d.date : a), from);
  await ensureMasses(dbx, from, to);

  const c = schema.churches;
  const m = schema.masses;
  const churches = await dbx.select().from(c).where(inArray(c.slug, Object.values(PLACES)));
  const masses = await dbx
    .select()
    .from(m)
    .where(and(gte(m.date, from), lte(m.date, to), eq(m.status, "scheduled")))
    .orderBy(asc(m.date), asc(m.time));
  const existing = masses.length
    ? await dbx.select().from(schema.intentions).where(inArray(schema.intentions.massId, masses.map((x) => x.id))).orderBy(asc(schema.intentions.position), asc(schema.intentions.id))
    : [];

  for (const d of future) {
    const church = churches.find((x) => x.slug === PLACES[d.place]);
    const text = d.intentions.map((x) => x.text).join(" & ");
    if (church && !church.acceptsIntentions) {
      plan.skipped.push({ date: d.date, day: dayLabel(d.date), place: d.place, text, warning: `${church.name}: mašni nameni se ne objavljajo` });
      continue;
    }
    const mass = church && masses.find((x) => x.date === d.date && x.churchId === church.id);
    if (!church || !mass) {
      plan.noMass.push({ date: d.date, day: dayLabel(d.date), place: d.place, text });
      continue;
    }
    const ok = d.intentions.filter((x) => x.text.length <= MAX);
    for (const x of d.intentions) if (x.text.length > MAX) plan.tooLong.push({ date: d.date, text: x.text });
    const now = existing.filter((x) => x.massId === mass.id);
    const add = ok.filter((x) => !now.some((y) => same(x, y)));
    const remove = now.filter((y) => !ok.some((x) => same(x, y))).map((y) => ({ id: y.id, text: y.text, kind: y.kind }));
    if (!add.length && !remove.length) {
      plan.same++;
      continue;
    }
    plan.changes.push({ massId: mass.id, date: d.date, day: dayLabel(d.date), time: timeLabel(mass.time), church: church.shortName, intentions: ok, add, remove });
  }
  return plan;
}

// ── intentions.import ───────────────────────────────────────────────────────
const intention = z.object({ text: z.string().trim().min(1).max(MAX), kind: z.enum(["deceased", "thanksgiving", "other"]) });

export const importIntentions = defineAction({
  name: "intentions.import",
  area: "mase",
  approvable: true,
  schema: z.object({
    /** Per Mass, its intentions as in the workbook (in order). */
    items: z.array(z.object({ massId: z.number().int(), intentions: z.array(intention) })).min(1, "Ni sprememb za uvoz.").max(2000),
  }),
  label: (p) => `Uvoz namenov iz Excela (${p.items.length} ${p.items.length === 1 ? "maša" : p.items.length === 2 ? "maši" : p.items.length < 5 ? "maše" : "maš"})`,
  check: async (p, tx) => {
    const ids = p.items.map((x) => x.massId);
    const found = await tx.select({ id: schema.masses.id, status: schema.masses.status }).from(schema.masses).where(inArray(schema.masses.id, ids));
    if (found.length !== new Set(ids).size) throw new UserError("Nekatere maše medtem ni več. Naložite datoteko znova.");
    if (found.some((x) => x.status === "cancelled")) throw new UserError("Nekatera maša je bila medtem odpovedana. Naložite datoteko znova.");
    // US-014: never intentions at a church that takes none (an MCP client could name such a Mass).
    const refusing = await tx
      .select({ id: schema.masses.id })
      .from(schema.masses)
      .innerJoin(schema.churches, eq(schema.churches.id, schema.masses.churchId))
      .where(and(inArray(schema.masses.id, ids), eq(schema.churches.acceptsIntentions, false)));
    if (refusing.length) throw new UserError(TOMAZ_WARNING + ".");
  },
  apply: async (p, { track, tx, requestedBy }) => {
    for (const item of p.items) await syncMass(tx, track, item, requestedBy);
  },
  tags: ["masses"],
});

/** Make one Mass's intentions exactly the workbook's: keep matching ones, remove the rest, add the new ones after. */
async function syncMass(
  tx: Tx,
  track: Parameters<typeof importIntentions.apply>[1]["track"],
  item: { massId: number; intentions: KoledarIntention[] },
  createdBy: string,
) {
  const i = schema.intentions;
  const now = await tx.select().from(i).where(eq(i.massId, item.massId)).orderBy(asc(i.position), asc(i.id));
  for (const y of now) if (!item.intentions.some((x) => same(x, y))) await track.delete("intentions", y.id);
  const kept = now.filter((y) => item.intentions.some((x) => same(x, y)));
  let position = kept.reduce((a, y) => Math.max(a, y.position + 1), 0);
  for (const x of item.intentions) {
    if (kept.some((y) => same(x, y))) continue;
    await track.insert("intentions", { massId: item.massId, kind: x.kind, text: x.text, position: position++, createdBy });
  }
}
