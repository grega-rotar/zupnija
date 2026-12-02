/**
 * Bulletins by e-mail (PRD US-005, ZUP-19): double opt-in subscribe, confirm
 * by a single-use token valid 48 hours, unsubscribe by the subscriber's
 * permanent token, the cleanup of unconfirmed addresses, queueing a published bulletin for
 * every active subscriber, and the numbers the editor's "Naročniki" tab shows.
 *
 * The confirmation goes out at once (sendMail). The bulletin goes only into
 * `outbox`; /api/cron/outbox sends it, throttled (lib/mail/outbox.ts).
 */
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, gte, isNotNull, isNull, like, lt, ne, or, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { now } from "@/lib/clock";
import { sendMail } from "@/lib/mail";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";
import { periodLabel } from "@/lib/bulletin/types";
import { bulletinMail, confirmMail, type BulletinMailInput, type Lists } from "./content";

const s = schema.newsletterSubscribers;
const o = schema.outbox;

export const NEWSLETTER_KIND = "newsletter";

export const confirmUrl = (token: string) => absoluteUrl(`/obvestila/potrdi?token=${encodeURIComponent(token)}`);
/**
 * The personal link in every mail: /obvestila/odjava opens the settings page
 * (keep or turn off each list). With `list` (the List-Unsubscribe header) the
 * one-click POST turns off only that list.
 */
export const unsubscribeUrl = (token: string, list?: ListName) =>
  absoluteUrl(`/obvestila/odjava?token=${encodeURIComponent(token)}${list ? `&seznam=${LIST_PARAM[list]}` : ""}`);
/** The answer to every accepted signup (ZUP-19), whether or not the address is already subscribed or was just sent a mail. */
export const THANK_YOU = "Na vaš elektronski naslov smo poslali sporočilo s povezavo za potrditev prijave.";

/** A confirmation link is valid this long; an unconfirmed address is deleted after it (deleteUnconfirmed). */
export const CONFIRM_VALID_MS = 48 * 60 * 60 * 1000;
/** At most one confirmation mail per address in this time. */
export const RESEND_AFTER_MS = 10 * 60 * 1000;

const newToken = () => randomBytes(24).toString("base64url");
const ago = (ms: number) => new Date(now().getTime() - ms);

/**
 * Subscribe `email` (already validated) by double opt-in (ZUP-19). A new or
 * unsubscribed address becomes pending and gets a confirmation mail with a
 * fresh single-use token; a pending one gets a new mail (and token) only if
 * the last one is older than 10 minutes; an active one gets nothing. The
 * caller says the same in every case, so nobody learns who is subscribed.
 */
export async function subscribe(email: string, lists: Lists = { monthly: true, weekly: false }): Promise<void> {
  const address = email.trim().toLowerCase();
  const confirmToken = newToken();
  const at = now();
  const wants = { wantsMonthly: lists.monthly, wantsWeekly: lists.weekly };
  const [row] = await db.select().from(s).where(eq(s.email, address));
  // An active address changes its lists through the link in its mails (/obvestila/nastavitve), not here.
  if (row?.status === "active") return;
  if (row) {
    // Conditional, so two submits at once send one mail.
    const [updated] = await db
      .update(s)
      .set({ status: "pending", confirmToken, confirmSentAt: at, consentAt: at, unsubscribedAt: null, ...wants })
      .where(and(eq(s.id, row.id), ne(s.status, "active"), or(isNull(s.confirmSentAt), lt(s.confirmSentAt, ago(RESEND_AFTER_MS)))))
      .returning({ id: s.id });
    if (!updated) return;
  } else {
    // A double submit races here; the unique e-mail keeps one row.
    const [created] = await db
      .insert(s)
      .values({ email: address, token: newToken(), confirmToken, confirmSentAt: at, consentAt: at, ...wants })
      .onConflictDoNothing()
      .returning();
    if (!created) return;
  }
  const mail = confirmMail(confirmUrl(confirmToken), lists);
  await sendMail({ to: address, ...mail });
}

export type ConfirmResult = "confirmed" | "invalid";

/**
 * The link in the confirmation mail: pending → active, once. The token is
 * cleared on use, and a token older than 48 hours, a newer mail's
 * replacement or an unsubscribed address's no longer works.
 */
export async function confirm(token: string | null | undefined): Promise<ConfirmResult> {
  return (await confirmSubscription(token)).result;
}

/** confirm, and what the address will get (the /obvestila/potrdi page says so). */
export async function confirmSubscription(token: string | null | undefined): Promise<{ result: ConfirmResult; lists: Lists | null }> {
  if (!token) return { result: "invalid", lists: null };
  const [row] = await db
    .update(s)
    .set({ status: "active", confirmedAt: now(), confirmToken: null })
    .where(and(eq(s.confirmToken, token), eq(s.status, "pending"), gte(s.confirmSentAt, ago(CONFIRM_VALID_MS))))
    .returning({ monthly: s.wantsMonthly, weekly: s.wantsWeekly });
  return row ? { result: "confirmed", lists: row } : { result: "invalid", lists: null };
}

/**
 * Deletes addresses still unconfirmed 48 hours after their last confirmation
 * mail (ZUP-19). /api/cron/outbox runs it every 5 minutes. Returns how many.
 */
export async function deleteUnconfirmed(): Promise<number> {
  const gone = await db
    .delete(s)
    .where(and(eq(s.status, "pending"), or(isNull(s.confirmSentAt), lt(s.confirmSentAt, ago(CONFIRM_VALID_MS)))))
    .returning({ id: s.id });
  return gone.length;
}

/** "mesecna" | "tedenska" in the one-click link (List-Unsubscribe) of each mail. */
export type ListName = "monthly" | "weekly";
export const LIST_PARAM: Record<ListName, string> = { monthly: "mesecna", weekly: "tedenska" };
export const listFromParam = (v: string | null | undefined): ListName | null =>
  v === LIST_PARAM.monthly ? "monthly" : v === LIST_PARAM.weekly ? "weekly" : null;
/** Outbox refs of each list's mails: "bulletin:12", "weekly:2026-12-07". */
const REF_PREFIX: Record<ListName, string> = { monthly: "bulletin:%", weekly: "weekly:%" };

/** The subscriber behind a mail link, for the settings page. */
export async function subscriberByToken(token: string | null | undefined) {
  if (!token) return null;
  const [row] = await db.select().from(s).where(eq(s.token, token));
  return row ? { email: row.email, status: row.status, monthly: row.status === "active" && row.wantsMonthly, weekly: row.status === "active" && row.wantsWeekly } : null;
}

/**
 * The settings behind the link in every mail (US-006): keep or turn off the
 * monthly bulletin and the weekly mail. Turning off both unsubscribes (as
 * before). Queued mails of a list turned off are dropped. Only an active
 * subscriber can turn a list back on.
 */
export async function setLists(token: string | null | undefined, lists: Lists): Promise<"done" | "unsubscribed" | "invalid"> {
  if (!token) return "invalid";
  const [row] = await db.select().from(s).where(eq(s.token, token));
  if (!row) return "invalid";
  if (!lists.monthly && !lists.weekly) {
    if (row.status !== "unsubscribed") {
      await db.update(s).set({ status: "unsubscribed", unsubscribedAt: now(), confirmToken: null }).where(eq(s.id, row.id));
    }
    await dropQueued(row.email);
    return "unsubscribed";
  }
  if (row.status !== "active") return "invalid";
  await db.update(s).set({ wantsMonthly: lists.monthly, wantsWeekly: lists.weekly }).where(eq(s.id, row.id));
  for (const l of ["monthly", "weekly"] as const) if (!lists[l]) await dropQueued(row.email, l);
  return "done";
}

async function dropQueued(email: string, list?: ListName) {
  await db
    .update(o)
    .set({ status: "failed", error: "Odjavljen." })
    .where(and(eq(o.to, email), eq(o.kind, NEWSLETTER_KIND), eq(o.status, "queued"), list ? like(o.ref, REF_PREFIX[list]) : undefined));
}

/**
 * The one-click POST and the old links: turn off one list (`list`), or
 * everything. Turning off the last list unsubscribes.
 */
export async function unsubscribe(token: string | null | undefined, list?: ListName | null): Promise<"done" | "invalid"> {
  if (!token) return "invalid";
  const [row] = await db.select().from(s).where(eq(s.token, token));
  if (!row) return "invalid";
  const keep: Lists = list && row.status === "active" ? { monthly: list !== "monthly" && row.wantsMonthly, weekly: list !== "weekly" && row.wantsWeekly } : { monthly: false, weekly: false };
  const r = await setLists(token, keep);
  return r === "invalid" ? "invalid" : "done";
}

/**
 * Called from bulletin.publish (inside its transaction): queue the bulletin
 * for every active subscriber, once. `mailed_at` is written directly, not
 * through the Tracker, and before the publish records the bulletin row, so
 * undoing the publish keeps it set and a re-publish never mails again.
 * Returns how many mails were queued.
 */
export async function queueBulletin(tx: Tx, bulletinId: number, content: Omit<BulletinMailInput, "pageUrl" | "pdfUrl">): Promise<number> {
  const b = schema.bulletins;
  const [row] = await tx
    .select({ mailedAt: b.mailedAt, periodStart: b.periodStart, mime: schema.uploads.mime })
    .from(b)
    .leftJoin(schema.uploads, eq(schema.uploads.id, b.uploadId))
    .where(eq(b.id, bulletinId));
  if (!row || row.mailedAt) return 0;
  await tx.update(b).set({ mailedAt: now() }).where(eq(b.id, bulletinId));

  const subscribers = await tx.select({ email: s.email, token: s.token }).from(s).where(and(eq(s.status, "active"), eq(s.wantsMonthly, true))).orderBy(s.id);
  if (!subscribers.length) return 0;
  const input: BulletinMailInput = {
    ...content,
    pageUrl: absoluteUrl(routes.announcements),
    pdfUrl: row.mime === "application/pdf" ? absoluteUrl(routes.bulletinPdf(row.periodStart)) : null,
  };
  const at = now();
  await tx.insert(o).values(
    subscribers.map((sub) => {
      const link = unsubscribeUrl(sub.token);
      const oneClick = unsubscribeUrl(sub.token, "monthly");
      const mail = bulletinMail(input, link);
      return {
        kind: NEWSLETTER_KIND,
        ref: `bulletin:${bulletinId}`,
        to: sub.email,
        ...mail,
        headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        sendAfter: at,
      };
    }),
  );
  return subscribers.length;
}

/**
 * Queue a published bulletin from what is stored (title, issue, article,
 * notices, the events read from it): for a go-live after the publish (the
 * scheduler, bulletin.setGoLive). Once, like queueBulletin.
 */
export async function queueBulletinFromDb(tx: Tx, bulletinId: number): Promise<number> {
  const b = schema.bulletins;
  const [row] = await tx.select().from(b).where(eq(b.id, bulletinId));
  if (!row || row.mailedAt || row.status !== "published") return 0;
  const notices = await tx.select({ text: schema.bulletinNotices.text }).from(schema.bulletinNotices).where(eq(schema.bulletinNotices.bulletinId, bulletinId)).orderBy(schema.bulletinNotices.position);
  const e = schema.events;
  const events = await tx.select({ title: e.title, date: e.date, time: e.time, place: e.place }).from(e).where(eq(e.sourceBulletinId, bulletinId)).orderBy(e.date, e.time);
  return queueBulletin(tx, bulletinId, {
    period: periodLabel(row.periodStart, row.periodEnd),
    issue: row.issue,
    article: row.article,
    notices: notices.map((n) => n.text),
    events: events.map((x) => ({ ...x, time: x.time === "00:00:00" ? null : x.time.slice(0, 5) })),
  });
}

/** Active subscribers per choice (US-006, get_overview): monthly only, weekly only, both. */
export async function subscriberCounts(dbx: Pick<typeof db, "select"> = db): Promise<{ monthly: number; weekly: number; both: number }> {
  const rows = await dbx.select({ m: s.wantsMonthly, w: s.wantsWeekly, n: count() }).from(s).where(eq(s.status, "active")).groupBy(s.wantsMonthly, s.wantsWeekly);
  const n = (m: boolean, w: boolean) => rows.find((r) => r.m === m && r.w === w)?.n ?? 0;
  return { monthly: n(true, false), weekly: n(false, true), both: n(true, true) };
}

export type NewsletterStats = {
  active: number;
  pending: number;
  unsubscribed: number;
  /** The newest bulletin that was mailed, and how far its sending got. */
  last: { title: string; mailedAt: Date; sent: number; total: number; queued: number; failed: number } | null;
  subscribers: { email: string; status: "pending" | "active" | "unsubscribed"; since: Date; monthly: boolean; weekly: boolean }[];
  /** Active subscribers per choice (US-006). */
  lists: { monthly: number; weekly: number; both: number };
};

export async function newsletterStats(): Promise<NewsletterStats> {
  const counts = await db.select({ status: s.status, n: count() }).from(s).groupBy(s.status);
  const n = (st: string) => counts.find((c) => c.status === st)?.n ?? 0;
  const b = schema.bulletins;
  const [lastB] = await db.select({ id: b.id, title: b.title, mailedAt: b.mailedAt }).from(b).where(isNotNull(b.mailedAt)).orderBy(desc(b.mailedAt)).limit(1);
  let last: NewsletterStats["last"] = null;
  if (lastB) {
    const [r] = await db
      .select({
        total: count(),
        sent: sql<number>`count(*) filter (where ${o.status} = 'sent')`.mapWith(Number),
        queued: sql<number>`count(*) filter (where ${o.status} = 'queued')`.mapWith(Number),
        failed: sql<number>`count(*) filter (where ${o.status} = 'failed')`.mapWith(Number),
      })
      .from(o)
      .where(eq(o.ref, `bulletin:${lastB.id}`));
    last = { title: lastB.title, mailedAt: lastB.mailedAt!, ...r };
  }
  const rows = await db.select().from(s).orderBy(desc(s.createdAt), desc(s.id));
  return {
    active: n("active"),
    pending: n("pending"),
    unsubscribed: n("unsubscribed"),
    last,
    subscribers: rows.map((r) => ({ email: r.email, status: r.status, since: r.confirmedAt ?? r.consentAt, monthly: r.wantsMonthly, weekly: r.wantsWeekly })),
    lists: await subscriberCounts(),
  };
}
