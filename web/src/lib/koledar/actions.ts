/**
 * calendar.setPdf (PRD US-010): attach the printed annual calendar (a PDF
 * already uploaded to the media library, `file-<sha1>-pdf`) to a pastoral
 * year, or take it off (fileId null). Stored in app_settings
 * "calendar.pdf.<2026-27>"; /koledar then shows "Prenesi letni koledar (PDF)".
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb, schema, type Db, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { UserError } from "@/lib/admin/errors";
import { now } from "@/lib/clock";
import { parseYear } from "./pastoral-year";

export const pdfKey = (year: string) => `calendar.pdf.${year}`;

export const setPdfSchema = z.object({
  year: z.string().refine((v) => parseYear(v) != null, "Leto: npr. 2026-27."),
  fileId: z
    .string()
    .regex(/^file-[a-f0-9]+-pdf$/, "Izberite datoteko PDF.")
    .nullable(),
});

/** The PDF of a pastoral year: its media id, or null. */
export async function calendarPdfId(year: string, dbx: Db | Tx = defaultDb): Promise<string | null> {
  const [row] = await dbx.select({ value: schema.appSettings.value }).from(schema.appSettings).where(eq(schema.appSettings.key, pdfKey(year)));
  return row?.value || null;
}

export const setPdfAction = defineAction<z.output<typeof setPdfSchema>>({
  name: "calendar.setPdf",
  area: "dogodki",
  approvable: true,
  schema: setPdfSchema,
  label: (p) => `Letni koledar ${parseYear(p.year)!.label}: ${p.fileId ? "PDF dodan" : "PDF odstranjen"}`,
  check: async (p, tx) => {
    if (!p.fileId) return;
    const [m] = await tx.select().from(schema.media).where(eq(schema.media.id, p.fileId));
    if (!m) throw new UserError("Te datoteke ni. Najprej jo naložite.");
    if (m.mime !== "application/pdf") throw new UserError("Izberite datoteko PDF.");
  },
  apply: async (p, { actor, track, tx }) => {
    const key = pdfKey(p.year);
    const values = { value: p.fileId ?? "", updatedAt: now(), updatedBy: actor.id };
    const [old] = await tx.select().from(schema.appSettings).where(eq(schema.appSettings.key, key));
    if (old) await track.update("app_settings", key, values);
    else await track.insert("app_settings", { key, ...values });
    return { year: p.year, fileId: p.fileId };
  },
  tags: ["events"],
});
