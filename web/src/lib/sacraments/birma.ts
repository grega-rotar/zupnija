/**
 * Birma only in the years it takes place (PRD US-009, FR-11). The switch
 * "Birma letos" (app_settings key "settings.birmaThisYear", default off) is
 * changed by the engine action `settings.birma` { on } (history, undo,
 * approval for helpers). While it is off nothing about birma is public: the
 * Birma tab of /zakramenti, birma events, birma search hits and the birma
 * Verouk group. Their content stays in the editor, unchanged.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb, schema, type Db, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { now } from "@/lib/clock";
import { cached } from "@/lib/data/cache";
import { isBirmaText } from "./birma-text";

export { isBirmaText };
export const BIRMA_KEY = "settings.birmaThisYear";

/** The switch, straight from the database (default off). */
export async function getBirmaThisYear(dbx: Db | Tx = defaultDb): Promise<boolean> {
  const [row] = await dbx.select({ value: schema.appSettings.value }).from(schema.appSettings).where(eq(schema.appSettings.key, BIRMA_KEY));
  return row?.value === "true";
}

/** The public site's read, cached under "content" (the action expires it). */
export const birmaVisible = cached(async () => getBirmaThisYear(), "birma", ["content"]);

/** Leave out what is about birma while the switch is off. */
export async function withoutBirma<T>(items: T[], text: (x: T) => unknown): Promise<T[]> {
  if (await birmaVisible()) return items;
  return items.filter((x) => !isBirmaText(text(x)));
}

export const birmaSchema = z.object({ on: z.boolean({ error: "Izberite, ali je birma letos." }) });

export const birmaAction = defineAction<z.output<typeof birmaSchema>>({
  name: "settings.birma",
  area: "zupnija",
  approvable: true,
  schema: birmaSchema,
  label: (p) => (p.on ? "Birma letos: vključeno" : "Birma letos: izključeno"),
  apply: async (p, { actor, track, tx }) => {
    const values = { value: p.on ? "true" : "false", updatedAt: now(), updatedBy: actor.id };
    const [old] = await tx.select().from(schema.appSettings).where(eq(schema.appSettings.key, BIRMA_KEY));
    if (old) await track.update("app_settings", BIRMA_KEY, values);
    else await track.insert("app_settings", { key: BIRMA_KEY, ...values });
    return { on: p.on };
  },
  tags: ["content", "events", "verouk"],
});
