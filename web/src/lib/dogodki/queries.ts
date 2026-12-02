/**
 * Events for the editor's Dogodki screen: upcoming events plus helpers'
 * pending event.save requests (new events and edits), marked as pending.
 */
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";
import { today } from "@/lib/clock";
import { formatMonthLong } from "@/lib/dates";
import type { EventSavePayload } from "./actions";

export type EventPending = {
  changeRequestId: number;
  /** true = a proposed new event; false = a proposed edit of `id`. */
  isNew: boolean;
  by: string;
  byName: string;
  at: Date;
};

export type EventItem = {
  /** Stable React key: "e12" for an event, "cr7" for a proposed new event. */
  key: string;
  /** null for a proposed new event that doesn't exist yet. */
  id: number | null;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  place: string;
  description: string;
  onFrontPage: boolean;
  /** The seasonal calendar on /koledar (US-010). */
  season: "advent" | "oratorij" | null;
  /** Online signups (US-016): open, the deadline, and how many came in. */
  signup: { open: boolean; deadline: string | null; count: number };
  /** Set when a helper's change waits for the owner; the fields above then show the proposal. */
  pending: EventPending | null;
};

export type EventMonth = { month: string; key: string; items: EventItem[] };


const hhmm = (t: string) => t.slice(0, 5);
const byWhen = (a: EventItem, b: EventItem) => (a.date + a.time).localeCompare(b.date + b.time);

type EventRow = typeof schema.events.$inferSelect;
const fromRow = (r: EventRow): EventItem => ({
  key: `e${r.id}`,
  id: r.id,
  title: r.title,
  date: r.date,
  time: hhmm(r.time),
  place: r.place,
  description: r.description,
  onFrontPage: r.onFrontPage,
  season: r.season === "advent" || r.season === "oratorij" ? r.season : null,
  signup: { open: r.signupOpen, deadline: r.signupDeadline, count: 0 },
  pending: null,
});

async function pendingSaves(dbx: Db) {
  const cr = schema.changeRequests;
  return dbx
    .select({ id: cr.id, payload: cr.payload, createdBy: cr.createdBy, createdAt: cr.createdAt, byName: schema.user.name })
    .from(cr)
    .innerJoin(schema.user, eq(schema.user.id, cr.createdBy))
    .where(and(eq(cr.status, "pending"), eq(cr.action, "event.save")))
    .orderBy(asc(cr.createdAt));
}

function applyPending(item: EventItem | null, cr: Awaited<ReturnType<typeof pendingSaves>>[number]): EventItem {
  const p = cr.payload as EventSavePayload;
  return {
    key: item?.key ?? `cr${cr.id}`,
    id: p.id ?? null,
    title: p.title,
    date: p.date,
    time: hhmm(p.time),
    place: p.place,
    description: p.description ?? "",
    onFrontPage: p.onFrontPage ?? false,
    season: p.season ?? null,
    signup: item?.signup ?? { open: false, deadline: null, count: 0 },
    pending: { changeRequestId: cr.id, isNew: !p.id, by: cr.createdBy, byName: cr.byName, at: cr.createdAt },
  };
}

/** Upcoming events (date ≥ today), with pending new events and edits, sorted by date and time. */
export async function listEvents(dbx: Db = defaultDb): Promise<EventItem[]> {
  const from = today();
  const rows = await dbx.select().from(schema.events).where(gte(schema.events.date, from));
  const items = new Map<string, EventItem>(rows.map((r) => [`e${r.id}`, fromRow(r)]));
  const crs = await pendingSaves(dbx);

  // A pending edit of an event that is already past today still shows when the proposal moves it forward.
  const missing = crs.map((c) => (c.payload as EventSavePayload).id).filter((id): id is number => !!id && !items.has(`e${id}`));
  if (missing.length) {
    for (const r of await dbx.select().from(schema.events).where(inArray(schema.events.id, missing))) items.set(`e${r.id}`, fromRow(r));
  }

  for (const c of crs) {
    const id = (c.payload as EventSavePayload).id;
    if (id) {
      const cur = items.get(`e${id}`);
      if (cur) items.set(cur.key, applyPending(cur, c));
    } else {
      items.set(`cr${c.id}`, applyPending(null, c));
    }
  }
  // US-016: how many signed up for each event.
  const ids = [...items.values()].map((i) => i.id).filter((id): id is number => id != null);
  const counts = ids.length
    ? await dbx.select({ id: schema.signups.eventId, n: count() }).from(schema.signups).where(inArray(schema.signups.eventId, ids)).groupBy(schema.signups.eventId)
    : [];
  for (const i of items.values()) {
    const n = counts.find((c) => c.id === i.id)?.n;
    if (n) i.signup = { ...i.signup, count: n };
  }
  return [...items.values()].filter((i) => i.date >= from).sort(byWhen);
}

/** Group a sorted list under month headings ("november"). */
export function groupByMonth(items: EventItem[]): EventMonth[] {
  const out: EventMonth[] = [];
  for (const it of items) {
    const key = it.date.slice(0, 7);
    let g = out[out.length - 1];
    if (!g || g.key !== key) out.push((g = { key, month: formatMonthLong(it.date), items: [] }));
    g.items.push(it);
  }
  return out;
}

/** One event as stored (published values), with a pending edit if a helper proposed one. */
export async function getEvent(id: number, dbx: Db = defaultDb): Promise<(EventItem & { proposed: EventItem | null }) | null> {
  const [row] = await dbx.select().from(schema.events).where(eq(schema.events.id, id));
  if (!row) return null;
  const item = fromRow(row);
  const [{ n }] = await dbx.select({ n: count() }).from(schema.signups).where(eq(schema.signups.eventId, id));
  item.signup = { ...item.signup, count: n };
  const cr = (await pendingSaves(dbx)).filter((c) => (c.payload as EventSavePayload).id === id).pop();
  return { ...item, proposed: cr ? applyPending(item, cr) : null };
}
