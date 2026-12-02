/**
 * Who is calling /api/mcp: the bearer token → its OAuth access token row →
 * the user → loadActor, so a connector acts with exactly the editor access of
 * the person who allowed it. No token, an unknown, expired or revoked one, a
 * disabled client, a token for another resource, an ended session or a
 * disabled user: null, answered with 401 and a WWW-Authenticate header that
 * points to the protected-resource metadata (RFC 9728), where an MCP client
 * finds the authorization server and starts OAuth.
 *
 * Tokens are opaque and stored hashed by the OAuth plugin (lib/auth.ts
 * storeTokens uses the same hashToken), so this is one indexed lookup.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { db as defaultDb, schema, type Db } from "@/db";
import { loadActor } from "@/lib/admin/actor";
import type { Actor } from "@/lib/admin/sections";
import { adminOrigin, hashToken, mcpResource, oauthIssuer } from "@/lib/auth";

export function bearerToken(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return m ? m[1] : null;
}

/** The actor behind a bearer token, or null when it does not (or no longer) grant access. */
export async function actorFromToken(token: string | null, dbx: Db = defaultDb): Promise<Actor | null> {
  if (!token) return null;
  const t = schema.oauthAccessToken;
  const [row] = await dbx
    .select({ token: t, clientDisabled: schema.oauthClient.disabled })
    .from(t)
    .innerJoin(schema.oauthClient, eq(schema.oauthClient.clientId, t.clientId))
    .where(eq(t.token, hashToken(token)));
  if (!row) return null;
  const at = row.token;
  if (at.revoked || !at.expiresAt || at.expiresAt.getTime() <= Date.now() || row.clientDisabled || !at.userId) return null;
  // Issued for some other resource (audience): not ours.
  if (at.resources?.length && !at.resources.includes(mcpResource())) return null;
  // Issued in a browser session that has since ended (signed out everywhere).
  if (at.sessionId) {
    const [s] = await dbx.select({ expiresAt: schema.session.expiresAt }).from(schema.session).where(eq(schema.session.id, at.sessionId));
    if (!s || s.expiresAt.getTime() <= Date.now()) return null;
  }
  // loadActor is null for a disabled (or deleted) user.
  return loadActor(dbx, at.userId);
}

/** Where MCP clients read which authorization server protects /api/mcp. */
export const protectedResourceMetadataUrl = () => `${adminOrigin()}/.well-known/oauth-protected-resource/api/mcp`;

/** RFC 9728 protected-resource metadata for /api/mcp. */
export function protectedResourceMetadata() {
  return {
    resource: mcpResource(),
    authorization_servers: [oauthIssuer()],
    scopes_supported: ["openid", "profile", "email", "offline_access"],
    bearer_methods_supported: ["header"],
    resource_name: "Urejanje — Župnija Pirniče",
  };
}

/** 401 for a missing or unusable token, telling the client where to start OAuth (RFC 6750, RFC 9728). */
export function unauthorized(hadToken: boolean): Response {
  const parts = [hadToken && 'error="invalid_token"', `resource_metadata="${protectedResourceMetadataUrl()}"`].filter(Boolean);
  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code: -32001, message: hadToken ? "Prijava je potekla ali je bila preklicana. Povežite znova." : "Potrebna je prijava (OAuth)." },
      id: null,
    },
    { status: 401, headers: { "WWW-Authenticate": `Bearer ${parts.join(", ")}`, "Cache-Control": "no-store" } },
  );
}
