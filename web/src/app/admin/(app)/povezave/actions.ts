"use server";

import "@/lib/admin/next";
import { refresh } from "next/cache";
import { toResult, UserError, type ActionResult } from "@/lib/admin/errors";
import { requireActor } from "@/lib/admin/session";
import { disconnect } from "@/lib/mcp/connections";

/** "Prekini" on Pomočnik AI: only ever the signed-in person's own connection. */
export async function disconnectApp(clientId: string): Promise<ActionResult<null>> {
  const res = await toResult(async () => {
    const actor = await requireActor();
    if (typeof clientId !== "string" || !clientId) throw new UserError("Te povezave ni več.");
    await disconnect(actor.id, clientId);
    return null;
  });
  if (res.ok) refresh();
  return res;
}
