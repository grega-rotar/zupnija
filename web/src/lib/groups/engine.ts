/**
 * Group engine actions beyond content.save (PRD US-012, US-016), for the
 * editor and the AI connector:
 *
 *   group.category  { id, category }  otroci | mladi | odrasli | sveti | drugo
 *
 * The group is a website document (content, type parishGroup); the action
 * changes one field of it through the Tracker, so history and undo work.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema, type Tx } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { UserError } from "@/lib/admin/errors";
import { CATEGORY_LABEL, GROUP_CATEGORIES } from "./category";

const c = schema.content;

export async function loadGroupDoc(tx: Tx, id: string) {
  const [row] = await tx.select().from(c).where(eq(c.id, id));
  if (!row || row.type !== "parishGroup") throw new UserError("Te skupine ni več.");
  return row;
}

export const groupCategorySchema = z.object({
  id: z.string().min(1),
  category: z.enum(GROUP_CATEGORIES, { error: "Izberite vrsto: otroci, mladi, odrasli, sveti ali drugo." }),
});

export const groupCategoryAction = defineAction<z.output<typeof groupCategorySchema>>({
  name: "group.category",
  area: "zupnija",
  approvable: true,
  schema: groupCategorySchema,
  label: async (p, tx) => `${String((await loadGroupDoc(tx, p.id)).data.title ?? "Skupina")}: ${CATEGORY_LABEL[p.category]}`,
  check: async (p, tx) => {
    await loadGroupDoc(tx, p.id);
  },
  apply: async (p, { track, tx }) => {
    const row = await loadGroupDoc(tx, p.id);
    await track.update("content", p.id, { data: { ...row.data, category: p.category } });
    return { id: p.id, category: p.category };
  },
  tags: ["content"],
});
