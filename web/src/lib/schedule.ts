/**
 * The periodic jobs (US-002 bulletin go-live, US-007 weekly mail), run by /api/cron/outbox every 5 minutes before it sends
 * what is due (docs/TECHNICAL.md, "Newsletter and the outbox cron"). Each
 * step is idempotent, so overlapping or repeated runs queue nothing twice.
 */
import "server-only";
import { db as defaultDb, type Db } from "@/db";
import { releaseDueBulletins } from "@/lib/bulletin/release";
import { queueWeekly, type WeeklyResult } from "@/lib/newsletter/weekly";

export type ScheduleResult = { released: number; queued: number; weekly: WeeklyResult };

export async function runSchedule(dbx: Db = defaultDb): Promise<ScheduleResult> {
  const r = await releaseDueBulletins(dbx);
  const weekly = await queueWeekly(dbx);
  return { released: r.released, queued: r.queued, weekly };
}
