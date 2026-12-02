/**
 * The periodic jobs, run by /api/cron/outbox every 5 minutes before it sends
 * what is due (docs/TECHNICAL.md, "Newsletter and the outbox cron"). Each
 * step is idempotent, so overlapping or repeated runs queue nothing twice.
 */
import "server-only";
import { db as defaultDb, type Db } from "@/db";
import { releaseDueBulletins } from "@/lib/bulletin/release";

export type ScheduleResult = { released: number; queued: number };

export async function runSchedule(dbx: Db = defaultDb): Promise<ScheduleResult> {
  const r = await releaseDueBulletins(dbx);
  return { released: r.released, queued: r.queued };
}
