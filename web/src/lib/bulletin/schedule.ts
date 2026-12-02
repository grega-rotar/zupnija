/**
 * When a bulletin goes live (PRD US-002, FR-2). A monthly bulletin becomes
 * public, and is e-mailed to monthly subscribers, at 06:00 Europe/Ljubljana on
 * the last Sunday of the month before the one it covers, so the priest can
 * upload January early and nobody has to come back on 27 December. A bulletin
 * for any other period (a week) goes live when it is published, as before.
 * "Objavi takoj" (bulletin.publish `now`, or bulletin.setGoLive) overrides it.
 *
 * Pure: no database. The scheduler (lib/schedule/run.ts) does the queueing.
 */
import { addDays, ljubljanaInstant, weekdayOf, type IsoDate } from "@/lib/dates";
import { isWholeMonth } from "./types";

/** The hour of the go-live on that Sunday (PRD §9 Open question 2: assumed 06:00). */
export const GO_LIVE_TIME = "06:00";

/** The last Sunday of `month` (1–12) of `year`: lastSundayOfMonth(2026, 12) → "2026-12-27". */
export function lastSundayOfMonth(year: number, month: number): IsoDate {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let d: IsoDate = `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  while (weekdayOf(d) !== "sunday") d = addDays(d, -1);
  return d;
}

/**
 * The default go-live of a period: for a whole month, 06:00 on the last Sunday
 * of the month before; null for anything else (it goes live on publish).
 */
export function defaultGoLive(periodStart: IsoDate, periodEnd: IsoDate): Date | null {
  if (!isWholeMonth(periodStart, periodEnd)) return null;
  const [y, m] = periodStart.split("-").map(Number);
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  return ljubljanaInstant(lastSundayOfMonth(prev.y, prev.m), GO_LIVE_TIME);
}

/** The go-live a publish at `now` stores: the default if still ahead, else now (a past date goes live at once). */
export function goLiveOnPublish(periodStart: IsoDate, periodEnd: IsoDate, now: Date, immediately = false): Date {
  const d = immediately ? null : defaultGoLive(periodStart, periodEnd);
  return d && d > now ? d : now;
}

const DAY = new Intl.DateTimeFormat("sl-SI", { timeZone: "Europe/Ljubljana", weekday: "short" });
const PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Ljubljana", day: "numeric", month: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" });

/** "Objava: ned. 27. 12. 2026 ob 6.00" (the editor's bulletin list). */
export function goLiveLabel(at: Date): string {
  const p = Object.fromEntries(PARTS.formatToParts(at).map((x) => [x.type, x.value]));
  const wd = DAY.format(at).replace(/\.$/, "");
  return `Objava: ${wd}. ${p.day}. ${p.month}. ${p.year} ob ${p.hour}.${p.minute}`;
}
