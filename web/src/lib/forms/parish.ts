/**
 * Where the public forms' mail goes: the parish inbox from Nastavitve
 * (`contactFormRecipient`, else the parish e-mail). US-015: every
 * submission of every form is also stored (form_submissions, the editor's
 * Sporočila), so nothing is lost when the mail can't go out.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { db as defaultDb, schema, type Db, type Tx } from "@/db";
import { now } from "@/lib/clock";
import { contentStore, readContactRecipient } from "@/lib/content/read";
import { sendMail } from "@/lib/mail";

export async function parishInbox(): Promise<string | null> {
  return readContactRecipient(await contentStore())?.recipient ?? null;
}

/** The warning in the editor when no address is set (US-015). */
export const NO_RECIPIENT = "Nastavite prejemnika sporočil";

export type FormKind = "kontakt" | "namen" | "vpis" | "obvestila" | "dogodek" | "skupina";
export const FORM_LABEL: Record<FormKind, string> = {
  kontakt: "Kontaktni obrazec",
  namen: "Prošnja za mašni namen",
  vpis: "Vpis k verouku",
  obvestila: "Prijava na obvestila",
  dogodek: "Prijava na dogodek",
  skupina: "Prijava v skupino",
};

type Lines = Array<[string, string | null | undefined]>;
const compose = (lines: Lines, body?: string) => [...lines.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`), ...(body ? ["", body] : [])].join("\n");

/** One mail to the parish inbox. Lines with an empty value are left out. Returns the address it went to, or null. */
export async function mailParish(subject: string, lines: Lines, body?: string, replyTo?: string): Promise<string | null> {
  const to = await parishInbox();
  if (!to) {
    console.error(`[obrazec] ni prejemnika (Nastavitve → Prejemnik sporočil): ${subject}`);
    return null;
  }
  await sendMail({ to, subject, text: compose(lines, body), replyTo });
  return to;
}

/**
 * A form's submission for the parish (US-015): stored in form_submissions
 * first, then mailed to the parish inbox once. Without a recipient it is only
 * stored; the editor's Sporočila then says "Nastavite prejemnika sporočil".
 */
export async function notifyParish(
  form: FormKind,
  subject: string,
  lines: Lines,
  opts: { body?: string; replyTo?: string; ref?: string } = {},
  dbx: Db | Tx = defaultDb,
): Promise<{ id: number; mailedTo: string | null }> {
  const s = schema.formSubmissions;
  const [row] = await dbx
    .insert(s)
    .values({ form, subject, text: compose(lines, opts.body), replyTo: opts.replyTo ?? null, ref: opts.ref ?? null, createdAt: now() })
    .returning({ id: s.id });
  const mailedTo = await mailParish(subject, lines, opts.body, opts.replyTo);
  if (mailedTo) await dbx.update(s).set({ mailedTo }).where(eq(s.id, row.id));
  return { id: row.id, mailedTo };
}
