/**
 * The AI apps a person has connected to /api/mcp (one OAuth consent each),
 * for the "Pomočnik AI" page, and taking one away again.
 */
import "server-only";
import { and, desc, eq, max } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";

export type Connection = { clientId: string; name: string; since: string | null; lastUsed: string | null };

export async function listConnections(userId: string, dbx: Db = defaultDb): Promise<Connection[]> {
  const c = schema.oauthConsent;
  const rows = await dbx
    .select({ clientId: c.clientId, name: schema.oauthClient.name, since: c.createdAt })
    .from(c)
    .innerJoin(schema.oauthClient, eq(schema.oauthClient.clientId, c.clientId))
    .where(eq(c.userId, userId))
    .orderBy(desc(c.createdAt));
  const t = schema.oauthAccessToken;
  const used = await dbx
    .select({ clientId: t.clientId, at: max(t.createdAt) })
    .from(t)
    .where(eq(t.userId, userId))
    .groupBy(t.clientId);
  const last = new Map(used.map((u) => [u.clientId, u.at]));
  return rows.map((r) => ({
    clientId: r.clientId,
    name: r.name?.trim() || "Neimenovana aplikacija",
    since: r.since?.toISOString() ?? null,
    lastUsed: last.get(r.clientId)?.toISOString() ?? null,
  }));
}

/** Forget the consent and every token of this person for this app: the next call gets 401. */
export async function disconnect(userId: string, clientId: string, dbx: Db = defaultDb): Promise<void> {
  await dbx.transaction(async (tx) => {
    await tx.delete(schema.oauthAccessToken).where(and(eq(schema.oauthAccessToken.userId, userId), eq(schema.oauthAccessToken.clientId, clientId)));
    await tx.delete(schema.oauthRefreshToken).where(and(eq(schema.oauthRefreshToken.userId, userId), eq(schema.oauthRefreshToken.clientId, clientId)));
    await tx.delete(schema.oauthConsent).where(and(eq(schema.oauthConsent.userId, userId), eq(schema.oauthConsent.clientId, clientId)));
  });
}
