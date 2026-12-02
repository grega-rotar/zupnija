/**
 * Online signups for events and groups (PRD US-016). The editor opens them
 * per event (event.signup { eventId, open, deadline? }) or group
 * (group.signup { id, open }); the event's or group's page then shows a form:
 * name, e-mail, phone (optional), number of people (events), message and
 * consent. A signup is stored (signups), mailed to the parish and kept in
 * Sporočila (US-015). After the deadline or while closed: "Prijave so zaprte."
 */
import "server-only";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb, schema, type Db, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { UserError } from "@/lib/admin/errors";
import { now, today } from "@/lib/clock";
import { formatDate } from "@/lib/dates";
import { loadGroupDoc } from "@/lib/groups/engine";
import { notifyParish } from "./parish";
import { signupOpenNow } from "./signup-open";
import { fields, submitPublicForm, type FormResult } from "./public";

export const SIGNUP_THANKS = "Hvala, prijava je oddana.";
export const SIGNUPS_CLOSED = "Prijave so zaprte.";

export { signupOpenNow };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// ── Engine actions ──────────────────────────────────────────────────────────
export const eventSignupSchema = z.object({
  eventId: z.number().int(),
  open: z.boolean(),
  /** Last day to sign up (YYYY-MM-DD); null/omitted = until the event. */
  deadline: z.string().regex(ISO, "Rok: YYYY-MM-DD.").nullish(),
});

async function loadEvent(tx: Tx, id: number) {
  const [row] = await tx.select().from(schema.events).where(eq(schema.events.id, id));
  if (!row) throw new UserError("Tega dogodka ni več.");
  return row;
}

export const eventSignupAction = defineAction<z.output<typeof eventSignupSchema>>({
  name: "event.signup",
  area: "dogodki",
  approvable: true,
  schema: eventSignupSchema,
  label: async (p, tx) => `Prijave na dogodek ${(await loadEvent(tx, p.eventId)).title}: ${p.open ? `odprte${p.deadline ? ` do ${formatDate(p.deadline)}` : ""}` : "zaprte"}`,
  check: async (p, tx) => {
    await loadEvent(tx, p.eventId);
  },
  apply: (p, { track }) => track.update("events", p.eventId, { signupOpen: p.open, signupDeadline: p.deadline ?? null }),
  tags: ["events"],
});

export const groupSignupSchema = z.object({ id: z.string().min(1), open: z.boolean() });

export const groupSignupAction = defineAction<z.output<typeof groupSignupSchema>>({
  name: "group.signup",
  area: "zupnija",
  approvable: true,
  schema: groupSignupSchema,
  label: async (p, tx) => `Prijave v skupino ${String((await loadGroupDoc(tx, p.id)).data.title ?? "")}: ${p.open ? "odprte" : "zaprte"}`,
  check: async (p, tx) => {
    await loadGroupDoc(tx, p.id);
  },
  apply: async (p, { track, tx }) => {
    const row = await loadGroupDoc(tx, p.id);
    await track.update("content", p.id, { data: { ...row.data, signupOpen: p.open } });
    return { id: p.id, open: p.open };
  },
  tags: ["content"],
});

// ── The public form ─────────────────────────────────────────────────────────
const signupSchema = z.object({
  name: fields.text("Vpišite ime in priimek.", 120),
  email: fields.email(),
  phone: fields.optionalPhone(),
  people: z.preprocess((v) => (v === "" || v == null ? 1 : Number(v)), z.number({ error: "Vpišite število oseb." }).int("Vpišite število oseb.").min(1, "Vsaj 1.").max(50, "Največ 50.")),
  message: fields.optional(1000),
  consent: fields.checkbox().refine((v) => v, "Potrebujemo vaše soglasje."),
});

export type SignupTarget = { kind: "event"; eventId: number } | { kind: "group"; slug: string };

/** A signup from an event's or group's page. */
export async function submitSignup(target: SignupTarget, data: FormData | Record<string, unknown>, opts: { ip?: string; dbx?: Db } = {}): Promise<FormResult> {
  const dbx = opts.dbx ?? defaultDb;
  return submitPublicForm({
    form: target.kind === "event" ? "prijava-dogodek" : "prijava-skupina",
    schema: signupSchema,
    data,
    thanks: SIGNUP_THANKS,
    ip: opts.ip,
    dbx,
    handle: async (p) => {
      const closed: FormResult = { ok: false, message: SIGNUPS_CLOSED, fieldErrors: {}, status: 409 };
      if (target.kind === "event") {
        const [ev] = await dbx.select().from(schema.events).where(eq(schema.events.id, target.eventId));
        if (!ev || !signupOpenNow(ev.signupOpen, ev.signupDeadline)) return closed;
        const [row] = await dbx
          .insert(schema.signups)
          .values({ eventId: ev.id, name: p.name, email: p.email, phone: p.phone ?? null, people: p.people, message: p.message ?? null, consentAt: now(), createdAt: now() })
          .returning({ id: schema.signups.id });
        await notifyParish(
          "dogodek",
          `Prijava na dogodek: ${ev.title}`,
          [
            ["Dogodek", `${ev.title}, ${formatDate(ev.date)}`],
            ["Ime", p.name],
            ["E-pošta", p.email],
            ["Telefon", p.phone],
            ["Število oseb", String(p.people)],
          ],
          { body: p.message, replyTo: p.email, ref: `signup:event:${ev.id}:${row.id}` },
          dbx,
        );
      } else {
        const [g] = await dbx.select().from(schema.content).where(and(eq(schema.content.type, "parishGroup"), eq(schema.content.slug, target.slug)));
        if (!g || !g.published || g.data.signupOpen !== true) return closed;
        const [row] = await dbx
          .insert(schema.signups)
          .values({ groupId: g.id, name: p.name, email: p.email, phone: p.phone ?? null, message: p.message ?? null, consentAt: now(), createdAt: now() })
          .returning({ id: schema.signups.id });
        await notifyParish(
          "skupina",
          `Prijava v skupino: ${String(g.data.title ?? "")}`,
          [
            ["Skupina", String(g.data.title ?? "")],
            ["Ime", p.name],
            ["E-pošta", p.email],
            ["Telefon", p.phone],
          ],
          { body: p.message, replyTo: p.email, ref: `signup:group:${g.id}:${row.id}` },
          dbx,
        );
      }
      return { ok: true, message: SIGNUP_THANKS };
    },
  });
}

// ── Reading (editor, MCP) ───────────────────────────────────────────────────
/** Signups per event id. */
export async function signupCounts(eventIds: number[], dbx: Db = defaultDb): Promise<Map<number, number>> {
  if (!eventIds.length) return new Map();
  const s = schema.signups;
  const rows = await dbx.select({ id: s.eventId, n: count() }).from(s).where(inArray(s.eventId, eventIds)).groupBy(s.eventId);
  return new Map(rows.map((r) => [r.id!, r.n]));
}

export async function eventSignups(eventId: number, dbx: Db = defaultDb) {
  const s = schema.signups;
  return dbx.select().from(s).where(eq(s.eventId, eventId)).orderBy(s.createdAt, s.id);
}

/** Open signups now, with their counts (get_overview). */
export async function openSignups(dbx: Db = defaultDb) {
  const t = today();
  const evs = (await dbx.select().from(schema.events).where(eq(schema.events.signupOpen, true))).filter((e) => signupOpenNow(true, e.signupDeadline, t));
  const counts = await signupCounts(evs.map((e) => e.id), dbx);
  const groups = (await dbx.select().from(schema.content).where(eq(schema.content.type, "parishGroup"))).filter((g) => g.data.signupOpen === true);
  const s = schema.signups;
  const gCounts = groups.length ? await dbx.select({ id: s.groupId, n: count() }).from(s).where(inArray(s.groupId, groups.map((g) => g.id))).groupBy(s.groupId) : [];
  return {
    events: evs.map((e) => ({ id: e.id, title: e.title, date: e.date, deadline: e.signupDeadline, signups: counts.get(e.id) ?? 0 })),
    groups: groups.map((g) => ({ id: g.id, title: String(g.data.title ?? ""), signups: gCounts.find((x) => x.id === g.id)?.n ?? 0 })),
  };
}
