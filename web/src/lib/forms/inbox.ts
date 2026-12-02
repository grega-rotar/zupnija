/**
 * The editor's Sporočila (US-015): every submission of every public form,
 * newest first, and whether the parish inbox is set.
 */
import "server-only";
import { desc } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";
import { FORM_LABEL, parishInbox, type FormKind } from "./parish";

export type Submission = {
  id: number;
  form: string;
  label: string;
  subject: string;
  text: string;
  replyTo: string | null;
  ref: string | null;
  mailedTo: string | null;
  createdAt: Date;
};

export async function listSubmissions(limit = 200, dbx: Db = defaultDb): Promise<Submission[]> {
  const s = schema.formSubmissions;
  const rows = await dbx.select().from(s).orderBy(desc(s.createdAt), desc(s.id)).limit(limit);
  return rows.map((r) => ({ ...r, label: FORM_LABEL[r.form as FormKind] ?? r.form }));
}

/** null when Nastavitve has a recipient (or the parish e-mail); else the warning to show. */
export async function recipientWarning(): Promise<string | null> {
  return (await parishInbox()) ? null : "Nastavite prejemnika sporočil";
}
