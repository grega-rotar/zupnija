/**
 * /koledar (PRD US-010): the whole pastoral year's public events by month,
 * September to August, with the season badges and filters (advent, oratorij),
 * the year's PDF when the editor attached one, and the links to /koledar.ics
 * and /dogodki.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { today } from "@/lib/clock";
import { mediaUrl } from "@/lib/content/read";
import { getEventsInRange, type PublicEvent } from "@/lib/data/events";
import { dateOf, type IsoDate } from "@/lib/dates";
import { calendarPdfId } from "./actions";
import { EVENT_SEASONS, inSeason, isSeason, monthsOf, parseYear, pastoralYear, yearStarting, type EventSeason, type PastoralYear } from "./pastoral-year";

const MONTHS = ["januar", "februar", "marec", "april", "maj", "junij", "julij", "avgust", "september", "oktober", "november", "december"];
const monthLabel = (ym: string) => {
  const m = MONTHS[Number(ym.slice(5, 7)) - 1];
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${ym.slice(0, 4)}`;
};

export type Koledar = {
  year: PastoralYear;
  prev: PastoralYear;
  next: PastoralYear;
  /** The filter in force (?sezona=advent), or null. */
  season: EventSeason | null;
  /** The seasonal calendars whose season it is today, for the links at the top. */
  current: EventSeason[];
  months: { key: string; label: string; events: PublicEvent[] }[];
  count: number;
  pdf: { url: string; filename: string | null } | null;
};

/** The seasons running on `date` (the homepage's Advent link, /koledar's links). */
export async function seasonsNow(date: IsoDate = today()): Promise<EventSeason[]> {
  const y = pastoralYear(date);
  const events = await getEventsInRange(y.from, y.to);
  return EVENT_SEASONS.filter((s) => inSeason(s, date, events.filter((e) => e.season === s).map((e) => dateOf(e.start))));
}

export async function getKoledar(leto?: string | null, sezona?: string | null): Promise<Koledar> {
  const t = today();
  const year = parseYear(leto) ?? pastoralYear(t);
  const season = isSeason(sezona) ? sezona : null;
  const all = await getEventsInRange(year.from, year.to);
  const events = season ? all.filter((e) => e.season === season) : all;
  const months = monthsOf(year).map((key) => ({ key, label: monthLabel(key), events: events.filter((e) => dateOf(e.start).startsWith(key)) }));

  const fileId = await calendarPdfId(year.key);
  const [file] = fileId ? await db.select().from(schema.media).where(eq(schema.media.id, fileId)) : [];
  const url = file ? mediaUrl(file.id) : null;

  return {
    year,
    prev: yearStarting(year.start - 1),
    next: yearStarting(year.start + 1),
    season,
    current: await seasonsNow(t),
    months,
    count: events.length,
    pdf: url ? { url, filename: file.filename } : null,
  };
}
