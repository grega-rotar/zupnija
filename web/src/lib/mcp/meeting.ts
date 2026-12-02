/**
 * What the December 2026 meeting added (PRD US-017), as the AI connector
 * reads it: get_overview's `meeting` block, and the new fields of website
 * documents in list_content / get_content with their defaults filled in.
 */
import "server-only";
import { and, asc, desc, eq, gt, isNotNull } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";
import { can, type Actor } from "@/lib/admin/sections";
import { now, today } from "@/lib/clock";
import { mediaUrl } from "@/lib/content/read";
import type { ContentType } from "@/lib/content/fields";
import { openSignups } from "@/lib/forms/signup";
import { categoryOf } from "@/lib/groups/category";
import { calendarPdfId } from "@/lib/koledar/actions";
import { pastoralYear } from "@/lib/koledar/pastoral-year";
import { getLiturgicalDay } from "@/lib/liturgy/day";
import { subscriberCounts } from "@/lib/newsletter/service";
import { getBirmaThisYear } from "@/lib/sacraments/birma";

type Data = Record<string, unknown>;

/** The new fields with their defaults: group category/signupOpen, person show*, church acceptsIntentions. */
export async function withDefaults(type: string, data: Data, dbx: Db = defaultDb): Promise<Data> {
  if (type === "parishGroup") return { ...data, category: categoryOf(data.category), signupOpen: data.signupOpen === true };
  if (type === "person") return { ...data, showPhoto: data.showPhoto === true, showEmail: data.showEmail === true, showPhone: data.showPhone === true };
  if (type === "church") {
    const slug = (data.slug as { current?: string } | undefined)?.current;
    const [c] = slug ? await dbx.select({ accepts: schema.churches.acceptsIntentions }).from(schema.churches).where(eq(schema.churches.slug, slug)) : [];
    // acceptsIntentions lives on the churches table (church.acceptsIntentions changes it, not content.save).
    return { ...data, acceptsIntentions: c ? c.accepts : true };
  }
  return data;
}

/** The new fields in a list_content row. */
export function listFields(type: ContentType, data: Data): Data {
  if (type === "parishGroup") return { category: data.category, signupOpen: data.signupOpen };
  if (type === "person") return { showPhoto: data.showPhoto, showEmail: data.showEmail, showPhone: data.showPhone };
  if (type === "church") return { acceptsIntentions: data.acceptsIntentions };
  return {};
}

/** get_overview's `meeting` block. */
export async function meetingOverview(actor: Actor, dbx: Db = defaultDb) {
  const t = today();
  const year = pastoralYear(t);
  const pdf = await calendarPdfId(year.key, dbx);
  const b = schema.bulletins;
  // The next bulletin to go live; else the newest live one.
  const [next] = await dbx
    .select({ id: b.id, title: b.title, goLiveAt: b.goLiveAt })
    .from(b)
    .where(and(eq(b.status, "published"), isNotNull(b.goLiveAt), gt(b.goLiveAt, now())))
    .orderBy(asc(b.goLiveAt))
    .limit(1);
  const [last] = next ? [] : await dbx.select({ id: b.id, title: b.title, goLiveAt: b.goLiveAt }).from(b).where(eq(b.status, "published")).orderBy(desc(b.periodStart)).limit(1);
  const liturgy = await getLiturgicalDay(t).catch(() => null);
  const churches = await dbx.select({ slug: schema.churches.slug, name: schema.churches.name, acceptsIntentions: schema.churches.acceptsIntentions }).from(schema.churches).orderBy(asc(schema.churches.position));
  return {
    birmaThisYear: await getBirmaThisYear(dbx),
    nextBulletin: next ?? last ?? null,
    subscribers: await subscriberCounts(dbx),
    signups: can(actor, "dogodki") || can(actor, "zupnija") ? await openSignups(dbx) : undefined,
    koledar: { year: year.label, key: year.key, from: year.from, to: year.to, pdf: pdf ? { fileId: pdf, url: mediaUrl(pdf) } : null },
    liturgy: liturgy ? { date: liturgy.date, title: liturgy.title, saint: liturgy.saint, thought: liturgy.thought } : null,
    churches,
  };
}
