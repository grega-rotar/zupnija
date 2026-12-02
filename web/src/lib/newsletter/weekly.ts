/**
 * The weekly mail (PRD US-007, FR-8): every Sunday from 12:00 Europe/Ljubljana
 * (PRD §9 Open question 2), the coming Monday–Sunday's Masses with their
 * church and intentions, and that week's events, to every active subscriber
 * who wants it (`wants_weekly`). An empty week (no Mass, no event) sends
 * nothing and logs "[tedenska] prazen teden".
 *
 * Run by the scheduler (lib/schedule.ts) through /api/cron/outbox; once per
 * week (`weekly_sent`). The mails go into `outbox` like the bulletin's,
 * ref "weekly:<Monday>", with the same personal settings link.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";
import { now, nowTime, today } from "@/lib/clock";
import { getEventsInRange, type PublicEvent } from "@/lib/data/events";
import { getMassDays } from "@/lib/data/masses";
import { addDays, dateOf, formatDayHeading, formatTime, timeOf, weekdayOf, type IsoDate } from "@/lib/dates";
import type { MassDay } from "@/lib/masses";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";
import { PARISH_NAME } from "@/lib/site/name";
import { frame, h, link, para, type Mail } from "./content";
import { NEWSLETTER_KIND, unsubscribeUrl } from "./service";

/** The hour on Sunday from which the weekly mail goes out. */
export const WEEKLY_TIME = "12:00";

const PREFIX: Record<string, string> = { deceased: "† ", thanksgiving: "" };

/** "7.–13. 12. 2026", "28. 12. 2026–3. 1. 2027". */
export function weekSpan(monday: IsoDate): string {
  const sunday = addDays(monday, 6);
  const [y1, m1, d1] = monday.split("-").map(Number);
  const [y2, m2, d2] = sunday.split("-").map(Number);
  if (y1 !== y2) return `${d1}. ${m1}. ${y1}–${d2}. ${m2}. ${y2}`;
  if (m1 !== m2) return `${d1}. ${m1}.–${d2}. ${m2}. ${y2}`;
  return `${d1}.–${d2}. ${m2}. ${y2}`;
}

export type WeeklyInput = { weekOf: IsoDate; days: MassDay[]; events: PublicEvent[] };

/** Is there anything to send: a Mass that is not cancelled, or an event? */
export const hasContent = (w: WeeklyInput) => w.events.length > 0 || w.days.some((d) => d.masses.length > 0);

const churchOf = (m: MassDay["masses"][number]) => m.church?.shortName || m.church?.name || "";

/** The mail for the week starting on Monday `weekOf`. Pure; the URLs come in absolute. */
export function buildWeeklyMail(w: WeeklyInput, settingsUrl: string, pageUrl = absoluteUrl(routes.masses)): Mail {
  const subject = `${PARISH_NAME} — teden ${weekSpan(w.weekOf)}`;
  const days = w.days.filter((d) => d.date >= w.weekOf && d.date <= addDays(w.weekOf, 6) && d.masses.length);
  const events = w.events.filter((e) => dateOf(e.start) >= w.weekOf && dateOf(e.start) <= addDays(w.weekOf, 6));

  const t: string[] = [subject, ""];
  let body = `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#7d5f1c">Tedenska obvestila</p>
<h1 style="margin:0;font-size:26px;font-weight:700;letter-spacing:-0.03em">Teden ${weekSpan(w.weekOf)}</h1>`;
  if (days.length) {
    t.push("SVETE MAŠE", "");
    body += h("Svete maše");
    for (const d of days) {
      const heading = formatDayHeading(d.date) + (d.liturgicalTitle ? ` — ${d.liturgicalTitle}` : "");
      t.push(heading);
      body += `<p style="margin:14px 0 4px;font-weight:700">${para(heading)}</p>`;
      for (const m of d.masses) {
        const cancelled = m.status === "cancelled";
        const line = `${formatTime(m.time)}, ${churchOf(m)}${cancelled ? " — odpade" : ""}`;
        const ints = cancelled ? [] : m.intentions.map((i) => `${PREFIX[i.kind ?? ""] ?? ""}${i.text}`);
        t.push(`• ${line}`, ...ints.map((x) => `    ${x}`));
        body += `<p style="margin:0 0 2px">${para(line)}</p>`;
        if (ints.length) body += `<p style="margin:0 0 8px 16px;color:#4d4840">${ints.map(para).join("<br>")}</p>`;
      }
      t.push("");
    }
  }
  if (events.length) {
    t.push("DOGODKI", "");
    body += h("Dogodki");
    for (const e of events) {
      const date = dateOf(e.start), time = timeOf(e.start);
      const line = `${e.title} — ${formatDayHeading(date)}${time && time !== "00:00" ? ` ob ${formatTime(time)}` : ""}${e.locationName ? `, ${e.locationName}` : ""}`;
      t.push(`• ${line}`);
      body += `<p style="margin:0 0 6px">${para(line)}</p>`;
    }
    t.push("");
  }
  t.push(`Ves razpored: ${pageUrl}`, "", "—", PARISH_NAME, `Nastavitve in odjava: ${settingsUrl}`);
  body += `<p style="margin:24px 0 0">${link(pageUrl, "Ves razpored svetih maš")}</p>`;
  return { subject, text: t.join("\n"), html: frame(subject, body, `${link(settingsUrl, "Nastavitve in odjava")}`) };
}

/** What the week starting `monday` holds, as the public site shows it. */
export async function weeklyContent(monday: IsoDate): Promise<WeeklyInput> {
  const sunday = addDays(monday, 6);
  const [days, events] = await Promise.all([getMassDays(monday, sunday), getEventsInRange(monday, sunday)]);
  return { weekOf: monday, days, events };
}

export type WeeklyResult = { week: IsoDate | null; queued: number; skipped?: "not-yet" | "done" | "empty" };

/**
 * The scheduler's weekly step: on Sunday from 12:00, queue the coming week
 * for every active weekly subscriber, once.
 */
export async function queueWeekly(dbx: Db = defaultDb): Promise<WeeklyResult> {
  const t = today();
  if (weekdayOf(t) !== "sunday" || nowTime() < WEEKLY_TIME) return { week: null, queued: 0, skipped: "not-yet" };
  const monday = addDays(t, 1);
  const ws = schema.weeklySent;
  const [done] = await dbx.select().from(ws).where(eq(ws.weekStart, monday));
  if (done) return { week: monday, queued: 0, skipped: "done" };

  const content = await weeklyContent(monday);
  return dbx.transaction(async (tx) => {
    // The row first: an overlapping run's insert conflicts and it queues nothing.
    const [claimed] = await tx.insert(ws).values({ weekStart: monday, createdAt: now() }).onConflictDoNothing().returning();
    if (!claimed) return { week: monday, queued: 0, skipped: "done" as const };
    if (!hasContent(content)) {
      console.info(`[tedenska] prazen teden ${monday}`);
      return { week: monday, queued: 0, skipped: "empty" as const };
    }
    const s = schema.newsletterSubscribers;
    const subs = await tx.select({ email: s.email, token: s.token }).from(s).where(and(eq(s.status, "active"), eq(s.wantsWeekly, true))).orderBy(s.id);
    if (subs.length) {
      const at = now();
      await tx.insert(schema.outbox).values(
        subs.map((sub) => {
          const mail = buildWeeklyMail(content, unsubscribeUrl(sub.token));
          const oneClick = unsubscribeUrl(sub.token, "weekly");
          return {
            kind: NEWSLETTER_KIND,
            ref: `weekly:${monday}`,
            to: sub.email,
            ...mail,
            headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
            sendAfter: at,
          };
        }),
      );
      await tx.update(ws).set({ count: subs.length }).where(eq(ws.weekStart, monday));
    }
    return { week: monday, queued: subs.length };
  });
}
