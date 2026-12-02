/**
 * The subscribe form, through the public forms' helper (lib/forms/public.ts):
 * honeypot, validation (an address and at least one list, US-006), and ZUP-19's limit of 5 signups per IP per hour. The
 * answer is THANK_YOU for every accepted signup (new, pending, active or
 * throttled address alike). The server action (actions.ts) calls this; tests
 * pass `ip`.
 */
import "server-only";
import { z } from "zod";
import { fields, submitPublicForm, type FormResult } from "@/lib/forms/public";
import { notifyParish } from "@/lib/forms/parish";
import { listsLabel } from "./content";
import { subscribe, THANK_YOU } from "./service";

/** The newsletter's own wording for the rate limit (PRD US-005). */
export const TOO_MANY_TRIES = "Preveč poskusov. Poskusite čez nekaj minut.";

/** Signups per IP per hour (ZUP-19). */
export const SIGNUP_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 };

/** US-006: at least one of the two lists. */
export const PICK_ONE = "Izberite vsaj eno obvestilo.";

const subscribeSchema = z
  .object({ email: fields.email(), monthly: fields.checkbox(), weekly: fields.checkbox() })
  .refine((v) => v.monthly || v.weekly, { message: PICK_ONE, path: ["lists"] });

export async function submitSubscribe(fd: FormData, ip?: string): Promise<FormResult> {
  const r = await submitPublicForm({
    form: "newsletter",
    schema: subscribeSchema,
    data: fd,
    thanks: THANK_YOU,
    ip,
    limit: SIGNUP_LIMIT,
    handle: async ({ email, monthly, weekly }) => {
      await subscribe(email, { monthly, weekly });
      // US-015: the parish hears of every signup too (the address confirms it by mail).
      await notifyParish("obvestila", `Prijava na obvestila: ${email}`, [
        ["E-pošta", email],
        ["Obvestila", listsLabel({ monthly, weekly })],
        ["Stanje", "čaka potrditev po e-pošti"],
      ]);
      return { ok: true, message: THANK_YOU };
    },
  });
  if (r.ok) return r;
  // The message is the field's own error (the address first, then the lists).
  return { ...r, message: r.status === 429 ? TOO_MANY_TRIES : (r.fieldErrors.email ?? r.fieldErrors.lists ?? r.message) };
}
