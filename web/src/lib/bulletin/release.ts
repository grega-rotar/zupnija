/**
 * The scheduler's bulletin step (PRD US-002): every published bulletin whose
 * go-live has passed and whose newsletter has not been queued yet is queued
 * now, once (`mailed_at`). Run by /api/cron/outbox every 5 minutes; the route
 * expires the public "bulletins" cache when anything was released, so the new
 * month replaces the old one on /oznanila within minutes of 06:00.
 */
import "server-only";
import { and, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";
import { now } from "@/lib/clock";
import { queueBulletinFromDb } from "@/lib/newsletter/service";

export type ReleaseResult = { released: number; queued: number };

export async function releaseDueBulletins(dbx: Db = defaultDb): Promise<ReleaseResult> {
  const b = schema.bulletins;
  const due = await dbx
    .select({ id: b.id })
    .from(b)
    .where(and(eq(b.status, "published"), isNull(b.mailedAt), isNotNull(b.goLiveAt), lte(b.goLiveAt, now())));
  let queued = 0;
  for (const { id } of due) queued += await dbx.transaction((tx) => queueBulletinFromDb(tx, id));
  return { released: due.length, queued };
}
