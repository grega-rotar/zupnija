/**
 * person.visibility (PRD US-013): which of a person's contacts are public.
 * The same three switches as in the person's form ("Javno: slika / e-pošta /
 * telefon"); only the ones given change. History and undo through the Tracker.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { UserError } from "@/lib/admin/errors";

const c = schema.content;

async function loadPerson(tx: Tx, id: string) {
  const [row] = await tx.select().from(c).where(eq(c.id, id));
  if (!row || row.type !== "person") throw new UserError("Te osebe ni več.");
  return row;
}

export const visibilitySchema = z
  .object({ id: z.string().min(1), photo: z.boolean().optional(), email: z.boolean().optional(), phone: z.boolean().optional() })
  .refine((p) => p.photo != null || p.email != null || p.phone != null, "Ni sprememb.");

const word = (on: boolean | undefined, what: string) => (on == null ? null : `${what} ${on ? "javno" : "skrito"}`);

export const personVisibilityAction = defineAction<z.output<typeof visibilitySchema>>({
  name: "person.visibility",
  area: "zupnija",
  approvable: true,
  schema: visibilitySchema,
  label: async (p, tx) =>
    `${String((await loadPerson(tx, p.id)).data.name ?? "Oseba")}: ${[word(p.photo, "slika"), word(p.email, "e-pošta"), word(p.phone, "telefon")].filter(Boolean).join(", ")}`,
  check: async (p, tx) => {
    await loadPerson(tx, p.id);
  },
  apply: async (p, { track, tx }) => {
    const row = await loadPerson(tx, p.id);
    const data = { ...row.data };
    if (p.photo != null) data.showPhoto = p.photo;
    if (p.email != null) data.showEmail = p.email;
    if (p.phone != null) data.showPhone = p.phone;
    await track.update("content", p.id, { data });
    return { showPhoto: data.showPhoto === true, showEmail: data.showEmail === true, showPhone: data.showPhone === true };
  },
  tags: ["content"],
});
