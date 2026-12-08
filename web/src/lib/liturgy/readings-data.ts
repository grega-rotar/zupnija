/**
 * The readings for /berila and the homepage (US-003): hozana's api.php,
 * cached per date for 24 h under the tag `readings:<date>`.
 *
 * Only dates near today are fetched: without a key hozana serves yesterday,
 * today and tomorrow; with HOZANA_API_KEY (10 requests a day) up to a week
 * ahead. Other dates get `reason: "link"`: the page shows what it knows (the
 * day, the Gospel line) and links the day on hozana.si.
 */
import "server-only";
import { unstable_cache } from "next/cache";
import { addDays, type IsoDate } from "@/lib/dates";
import { fetchReadings, type HozanaReadings } from "./readings";

export type Readings = ({ available: true } & HozanaReadings) | { available: false; reason: "link" | "unavailable" };

/** The dates /berila fetches from hozana, relative to today: without a key, and with one. */
export const READINGS_WINDOW = { before: 1, after: 1 } as const;
export const READINGS_WINDOW_KEY = { before: 1, after: 7 } as const;

export function inReadingsWindow(date: IsoDate, today: IsoDate, key = process.env.HOZANA_API_KEY): boolean {
  const w = key ? READINGS_WINDOW_KEY : READINGS_WINDOW;
  return date >= addDays(today, -w.before) && date <= addDays(today, w.after);
}

/** A failure throws inside the cache so it is not kept for a day. */
function cachedFetch(date: IsoDate): Promise<HozanaReadings | null> {
  if (process.env.VITEST) return fetchReadings(date);
  return unstable_cache(
    async () => {
      const r = await fetchReadings(date);
      if (!r) throw new Error("hozana: no readings");
      return r;
    },
    ["liturgy", "readings", date],
    { revalidate: 24 * 60 * 60, tags: [`readings:${date}`] },
  )().catch(() => null);
}

export async function getReadings(date: IsoDate, today: IsoDate): Promise<Readings> {
  if (!inReadingsWindow(date, today)) return { available: false, reason: "link" };
  const r = await cachedFetch(date);
  return r ? { available: true, ...r } : { available: false, reason: "unavailable" };
}
