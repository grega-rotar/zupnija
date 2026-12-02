/**
 * Mass and intention actions (area "mase"): add or remove an intention, cancel
 * or restore a Mass. All writes go through the Tracker (see admin/engine.ts).
 *
 * Cancelling or restoring sets masses.edited_at, so ensureMasses never
 * regenerates that Mass (FR-7). Intentions protect a Mass on their own.
 */
import { and, asc, eq, gt, max, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { UserError } from "@/lib/admin/errors";
import { now } from "@/lib/clock";
import { addDays } from "@/lib/dates";
import { ensureMasses } from "./ensure";
import { openIntentionRequest } from "./requests";
import { dayLabel, hhmm, kindPrefix, timeLabel } from "./format";
import { NO_INTENTIONS } from "./requests";

const m = schema.masses;
const i = schema.intentions;

async function loadMass(tx: Tx, massId: number) {
  const [row] = await tx
    .select({ mass: m, church: schema.churches.shortName, accepts: schema.churches.acceptsIntentions })
    .from(m)
    .innerJoin(schema.churches, eq(schema.churches.id, m.churchId))
    .where(eq(m.id, massId));
  if (!row) throw new UserError("Te maše ni več.");
  return row;
}

/** "sreda, 28. oktober, 18.30, Marijina cerkev" */
async function massWhere(tx: Tx, massId: number): Promise<string> {
  const { mass, church } = await loadMass(tx, massId);
  return `${dayLabel(mass.date)}, ${timeLabel(mass.time)}, ${church}`;
}

const intentionsOf = (tx: Tx, massId: number) =>
  tx.select().from(i).where(eq(i.massId, massId)).orderBy(asc(i.position), asc(i.id));

async function nextPosition(tx: Tx, massId: number): Promise<number> {
  const [r] = await tx.select({ p: max(i.position) }).from(i).where(eq(i.massId, massId));
  return r?.p == null ? 0 : r.p + 1;
}

// ── intention.add ───────────────────────────────────────────────────────────
export const addIntention = defineAction({
  name: "intention.add",
  area: "mase",
  approvable: true,
  schema: z.object({
    massId: z.number().int(),
    text: z
      .string({ error: "Vpišite, za koga je namen." })
      .trim()
      .min(1, "Vpišite, za koga je namen.")
      .max(200, "Največ 200 znakov."),
    kind: z.enum(["deceased", "thanksgiving", "other"]),
    /** Set when the intention comes from a visitor's request (Prošnje): it is marked done with it (US-007). */
    requestId: z.number().int().optional(),
  }),
  label: (p) => `Nov namen ${kindPrefix(p.kind)} ${p.text}`,
  check: async (p, tx) => {
    const { mass, accepts } = await loadMass(tx, p.massId);
    if (mass.status === "cancelled") throw new UserError("Maša je bila medtem odpovedana.");
    // US-014: no intentions at a church that takes none (sv. Tomaž).
    if (!accepts) throw new UserError(NO_INTENTIONS);
    if (p.requestId != null) await openIntentionRequest(tx, p.requestId);
  },
  apply: async (p, { track, tx, actor, requestedBy }) => {
    const row = await track.insert("intentions", {
      massId: p.massId,
      kind: p.kind,
      text: p.text,
      position: await nextPosition(tx, p.massId),
      createdBy: requestedBy,
    });
    if (p.requestId != null) {
      await track.update("intention_requests", p.requestId, { status: "done", intentionId: row.id, decidedBy: actor.id, decidedAt: now() });
    }
    return row;
  },
  tags: ["masses"],
});

// ── intention.remove ────────────────────────────────────────────────────────
/** The label is computed after apply, when the row is gone; remember it here. */
const removed = new WeakMap<object, string>();

async function loadIntention(tx: Tx, id: number) {
  const [row] = await tx.select().from(i).where(eq(i.id, id));
  if (!row) throw new UserError("Tega namena ni več.");
  return row;
}

export const removeIntention = defineAction({
  name: "intention.remove",
  area: "mase",
  approvable: true,
  schema: z.object({ intentionId: z.number().int() }),
  label: async (p, tx) => {
    const cached = removed.get(p);
    if (cached) return cached;
    const row = await loadIntention(tx, p.intentionId);
    return `Odstranjen namen ${kindPrefix(row.kind)} ${row.text}`;
  },
  check: async (p, tx) => {
    await loadIntention(tx, p.intentionId);
  },
  apply: async (p, { track, tx }) => {
    const row = await loadIntention(tx, p.intentionId);
    removed.set(p, `Odstranjen namen ${kindPrefix(row.kind)} ${row.text}`);
    await track.delete("intentions", p.intentionId);
  },
  tags: ["masses"],
});

// ── mass.cancel ─────────────────────────────────────────────────────────────
/** The next Mass after this one (by date and time) that still takes place. */
async function nextMass(tx: Tx, mass: typeof m.$inferSelect) {
  await ensureMasses(tx, mass.date, addDays(mass.date, 14));
  const [next] = await tx
    .select()
    .from(m)
    .where(
      and(
        eq(m.status, "scheduled"),
        ne(m.id, mass.id),
        gt(sql`(${m.date}, ${m.time})`, sql`(${mass.date}::date, ${mass.time}::time)`),
      ),
    )
    .orderBy(asc(m.date), asc(m.time))
    .limit(1);
  return next ?? null;
}

export const cancelMass = defineAction({
  name: "mass.cancel",
  area: "mase",
  approvable: true,
  schema: z.object({
    massId: z.number().int(),
    reason: z.string().trim().max(200, "Največ 200 znakov.").optional(),
    intentionHandling: z.enum(["next", "keep"]).optional(),
  }),
  label: async (p, tx) => `Odpoved maše: ${await massWhere(tx, p.massId)}`,
  check: async (p, tx) => {
    const { mass } = await loadMass(tx, p.massId);
    if (mass.status === "cancelled") throw new UserError("Ta maša je že odpovedana.");
    if (!p.intentionHandling && (await intentionsOf(tx, p.massId)).length)
      throw new UserError("Izberite, kaj naj bo z namenom.");
  },
  apply: async (p, { track, tx }) => {
    const { mass } = await loadMass(tx, p.massId);
    if (p.intentionHandling === "next") {
      const list = await intentionsOf(tx, p.massId);
      if (list.length) {
        const next = await nextMass(tx, mass);
        if (!next) throw new UserError("Ni naslednje maše, na katero bi prestavili namen.");
        let pos = await nextPosition(tx, next.id);
        for (const it of list) {
          await track.update("intentions", it.id, { massId: next.id, movedFromMassId: mass.id, position: pos++ });
        }
      }
    }
    return track.update("masses", p.massId, { status: "cancelled", cancelReason: p.reason || null, editedAt: now() });
  },
  tags: ["masses"],
});

// ── mass.restore ────────────────────────────────────────────────────────────
export const restoreMass = defineAction({
  name: "mass.restore",
  area: "mase",
  approvable: true,
  schema: z.object({ massId: z.number().int() }),
  label: async (p, tx) => {
    const { mass, church } = await loadMass(tx, p.massId);
    return `Maša spet na urniku: ${dayLabel(mass.date)}, ${timeLabel(mass.time)}, ${church}`;
  },
  check: async (p, tx) => {
    const { mass } = await loadMass(tx, p.massId);
    if (mass.status !== "cancelled") throw new UserError("Ta maša ni odpovedana.");
  },
  // Moved intentions stay where they were moved (US-006).
  apply: (p, { track }) => track.update("masses", p.massId, { status: "scheduled", cancelReason: null, editedAt: now() }),
  tags: ["masses"],
});

// ── mass.setTime ────────────────────────────────────────────────────────────
/**
 * Move one Mass to another time on the same day and in the same church (e.g.
 * only today 19.00 instead of 18.30); the regular schedule stays as it is.
 * Its intentions move with it. moved_from_time keeps the schedule slot taken
 * (see ensure.ts); moving it back to that time clears it.
 */
export const setMassTime = defineAction({
  name: "mass.setTime",
  area: "mase",
  approvable: true,
  schema: z.object({
    massId: z.number().int(),
    time: z.string().regex(/^([01]\d|2[0-3])[:.][0-5]\d$/, "Vpišite uro, npr. 19:00.").transform((t) => t.replace(".", ":")),
  }),
  label: async (p, tx) => `Nova ura maše: ${await massWhere(tx, p.massId)} → ${timeLabel(p.time)}`,
  check: async (p, tx) => {
    const { mass } = await loadMass(tx, p.massId);
    if (hhmm(mass.time) === p.time) throw new UserError("Maša je že ob tej uri.");
    const [clash] = await tx
      .select({ id: m.id })
      .from(m)
      .where(and(eq(m.date, mass.date), eq(m.churchId, mass.churchId), eq(m.time, p.time), ne(m.id, mass.id)));
    if (clash) throw new UserError("Ta dan je v tej cerkvi ob tej uri že maša.");
  },
  apply: async (p, { track, tx }) => {
    const { mass } = await loadMass(tx, p.massId);
    const origin = mass.movedFromTime ?? (mass.source === "schedule" ? mass.time : null);
    const movedFromTime = origin && hhmm(origin) === p.time ? null : origin;
    return track.update("masses", p.massId, { time: p.time, movedFromTime, editedAt: now() });
  },
  tags: ["masses"],
});

// ── church.acceptsIntentions (US-014) ───────────────────────────────────────
export const acceptsIntentionsSchema = z.object({
  slug: z.string().min(1, "Izberite cerkev."),
  accepts: z.boolean(),
});

/**
 * Whether a church takes Mass intentions. Off (sv. Tomaž): the request form
 * doesn't offer it, a request for it is refused, intention.add refuses its
 * Masses, the import skips it and the site never shows an intention there.
 */
export const setAcceptsIntentions = defineAction({
  name: "church.acceptsIntentions",
  area: "mase",
  approvable: true,
  schema: acceptsIntentionsSchema,
  label: async (p, tx) => {
    const [c] = await tx.select().from(schema.churches).where(eq(schema.churches.slug, p.slug));
    return `${c?.name ?? p.slug}: ${p.accepts ? "sprejema mašne namene" : "ne sprejema mašnih namenov"}`;
  },
  check: async (p, tx) => {
    const [c] = await tx.select().from(schema.churches).where(eq(schema.churches.slug, p.slug));
    if (!c) throw new UserError("Te cerkve ni.");
  },
  apply: async (p, { track, tx }) => {
    const [c] = await tx.select().from(schema.churches).where(eq(schema.churches.slug, p.slug));
    return track.update("churches", c.id, { acceptsIntentions: p.accepts });
  },
  tags: ["masses", "content"],
});
