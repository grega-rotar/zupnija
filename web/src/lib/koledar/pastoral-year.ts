/**
 * The pastoral year (PRD US-010): 1 September to 31 August, labelled
 * "2026/27", in URLs "2026-27" (/koledar?leto=2026-27). Seasonal calendars:
 * events tagged "advent" or "oratorij" (events.season). Pure, client-safe.
 */
import { addDays, weekdayOf, type IsoDate } from "@/lib/dates";

export type PastoralYear = { from: IsoDate; to: IsoDate; label: string; key: string; start: number };

export const EVENT_SEASONS = ["advent", "oratorij"] as const;
export type EventSeason = (typeof EVENT_SEASONS)[number];
export const isSeason = (v: unknown): v is EventSeason => (EVENT_SEASONS as readonly unknown[]).includes(v);

export const SEASON_LABEL: Record<EventSeason, string> = { advent: "Advent", oratorij: "Oratorij" };
/** The link at the top of /koledar inside the season. */
export const SEASON_CALENDAR: Record<EventSeason, string> = { advent: "Adventni koledar", oratorij: "Oratorijski koledar" };

/** The year starting on 1 September of `start`. */
export function yearStarting(start: number): PastoralYear {
  const end = String((start + 1) % 100).padStart(2, "0");
  return { from: `${start}-09-01`, to: `${start + 1}-08-31`, label: `${start}/${end}`, key: `${start}-${end}`, start };
}

/** pastoralYear("2026-12-02") → 2026-09-01 … 2027-08-31, "2026/27". */
export function pastoralYear(date: IsoDate): PastoralYear {
  const y = Number(date.slice(0, 4));
  return yearStarting(Number(date.slice(5, 7)) >= 9 ? y : y - 1);
}

/** "?leto=2025-26" → that year; anything else (or a mismatched pair) → null. */
export function parseYear(v: unknown): PastoralYear | null {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})$/.exec(v) : null;
  if (!m) return null;
  const start = Number(m[1]);
  if (start < 2000 || start > 2100 || Number(m[2]) !== (start + 1) % 100) return null;
  return yearStarting(start);
}

/** The months of a year in order, "2026-09" … "2027-08". */
export function monthsOf(y: PastoralYear): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((8 + i) % 12) + 1;
    const year = m >= 9 ? y.start : y.start + 1;
    return `${year}-${String(m).padStart(2, "0")}`;
  });
}

/** The First Sunday of Advent of `year`: the Sunday from 27 November to 3 December. */
export function adventStart(year: number): IsoDate {
  let d: IsoDate = `${year}-11-27`;
  while (weekdayOf(d) !== "sunday") d = addDays(d, 1);
  return d;
}

/**
 * Is `date` inside the season? Advent: its first Sunday to 24 December
 * (2026: 29 November – 24 December). Oratorij: from 30 days before the
 * year's first oratorij event to its last one (PRD §9 Open question 5:
 * the seasonal calendars are the tagged events).
 */
export function inSeason(season: EventSeason, date: IsoDate, eventDates: IsoDate[] = []): boolean {
  if (season === "advent") {
    const y = Number(date.slice(0, 4));
    return date >= adventStart(y) && date <= `${y}-12-24`;
  }
  if (!eventDates.length) return false;
  const sorted = [...eventDates].sort();
  return date >= addDays(sorted[0], -30) && date <= sorted[sorted.length - 1];
}
