/**
 * AI connector (MCP): the bearer-token guard, the whole OAuth flow (dynamic
 * registration, sign-in resume, consent, PKCE token) and the tools, which run
 * the same engine actions as the screens.
 */
import { createHash, randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import "@/lib/admin/registry";
import { listActions } from "@/lib/admin/engine";
import type { Actor } from "@/lib/admin/sections";
import { adminOrigin, auth, hashToken, mcpResource, oauthReturnPath, verifyMagicLink } from "@/lib/auth";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { makeUser, resetDb } from "@/test/db";
import { ACTION_DESCRIPTIONS, actionsFor } from "./actions";
import { actorFromToken, protectedResourceMetadata } from "./auth";
import { disconnect, listConnections } from "./connections";
import { handleMcp } from "./handler";
import { createMcpServer } from "./server";

// Mail goes to the dev outbox (the magic link is read from there).
delete process.env.RESEND_API_KEY;

const HOUR = 3600_000;
const EVENT = { title: "Srečanje ključarjev", date: "2026-11-05", time: "08:00", place: "Marijina cerkev", description: "", onFrontPage: false };

/** A registered client and an access token for `userId`, as the OAuth plugin stores them. */
async function issueToken(userId: string, opts: { expiresIn?: number; resources?: string[]; clientDisabled?: boolean } = {}) {
  const clientId = `c-${randomBytes(4).toString("hex")}`;
  await db.insert(schema.oauthClient).values({ id: clientId, clientId, redirectUris: ["https://claude.ai/api/mcp/auth_callback"], disabled: !!opts.clientDisabled });
  const raw = randomBytes(24).toString("base64url");
  await db.insert(schema.oauthAccessToken).values({
    id: `t-${clientId}`,
    token: hashToken(raw),
    clientId,
    userId,
    scopes: ["openid"],
    resources: opts.resources ?? [mcpResource()],
    expiresAt: new Date(Date.now() + (opts.expiresIn ?? HOUR)),
    createdAt: new Date(),
  });
  return raw;
}

const rpc = (method: string, params: object = {}, id = 1) => ({ jsonrpc: "2.0", id, method, params });
const INIT = rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });

function mcpRequest(body: unknown, token?: string) {
  return new Request(`${adminOrigin()}/api/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

/** An MCP client connected in memory to the server for this actor. */
async function connect(actor: Actor) {
  const server = createMcpServer(actor);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0]?.text ?? "");
const json = (r: unknown) => JSON.parse(text(r));

beforeEach(async () => {
  await resetDb();
  clearDevOutbox();
});

describe("bearer guard", () => {
  it("no token: 401 with WWW-Authenticate pointing to the protected-resource metadata", async () => {
    const res = await handleMcp(mcpRequest(INIT));
    expect(res.status).toBe(401);
    const h = res.headers.get("www-authenticate")!;
    expect(h).toMatch(/^Bearer /);
    expect(h).toContain(`resource_metadata="${adminOrigin()}/.well-known/oauth-protected-resource/api/mcp"`);
    expect(h).not.toContain("invalid_token");
  });

  it("unknown token: 401 invalid_token", async () => {
    const res = await handleMcp(mcpRequest(INIT, "nonsense"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("a valid token answers MCP as that user", async () => {
    await makeUser("blaz", { isOwner: true });
    const token = await issueToken("blaz");
    const res = await handleMcp(mcpRequest(INIT, token));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.serverInfo.name).toBe("zupnija-pirnice");

    const list = await handleMcp(mcpRequest(rpc("tools/list", {}, 2), token));
    const names = (await list.json()).result.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual(expect.arrayContaining(["get_overview", "list_actions", "perform_action", "undo_last", "approve_change"]));
  });

  it("expired, revoked, other-resource and disabled-client tokens give nothing", async () => {
    await makeUser("blaz", { isOwner: true });
    expect(await actorFromToken(await issueToken("blaz", { expiresIn: -1000 }))).toBeNull();
    expect(await actorFromToken(await issueToken("blaz", { resources: ["https://drugje.example/api"] }))).toBeNull();
    expect(await actorFromToken(await issueToken("blaz", { clientDisabled: true }))).toBeNull();
    const t = await issueToken("blaz");
    await db.update(schema.oauthAccessToken).set({ revoked: new Date() });
    expect(await actorFromToken(t)).toBeNull();
  });

  it("a disabled user's token stops working, and taking access away deletes the tokens", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    await makeUser("marta", { sections: ["dogodki"] });
    const t = await issueToken("marta");
    expect((await actorFromToken(t))?.id).toBe("marta");

    await db.update(schema.user).set({ disabledAt: new Date() }).where(eq(schema.user.id, "marta"));
    expect(await actorFromToken(t)).toBeNull();
    await db.update(schema.user).set({ disabledAt: null }).where(eq(schema.user.id, "marta"));

    const client = await connect(blaz);
    const r = await client.callTool({ name: "perform_action", arguments: { name: "person.revoke", payload: { userId: "marta" } } });
    expect(json(r)).toMatchObject({ ok: true, status: "applied" });
    expect(await db.select().from(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, "marta"))).toHaveLength(0);
    expect(await actorFromToken(t)).toBeNull();
  });

  it("Pomočnik AI lists a person's connected apps and disconnecting one ends only that person's access", async () => {
    await makeUser("blaz", { isOwner: true });
    await makeUser("marta", { sections: ["dogodki"] });
    const t = await issueToken("marta");
    const [tok] = await db.select().from(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, "marta"));
    await db.update(schema.oauthClient).set({ name: "Claude" }).where(eq(schema.oauthClient.clientId, tok.clientId));
    const now = new Date();
    for (const userId of ["marta", "blaz"])
      await db.insert(schema.oauthConsent).values({ id: `k-${userId}`, clientId: tok.clientId, userId, scopes: ["openid"], createdAt: now, updatedAt: now });
    const other = await issueToken("blaz");

    expect(await listConnections("marta")).toMatchObject([{ clientId: tok.clientId, name: "Claude" }]);
    expect((await listConnections("marta"))[0].lastUsed).not.toBeNull();

    await disconnect("marta", tok.clientId);
    expect(await listConnections("marta")).toEqual([]);
    expect(await actorFromToken(t)).toBeNull();
    expect(await listConnections("blaz")).toHaveLength(1);
    expect((await actorFromToken(other))?.id).toBe("blaz");
  });

  it("protected-resource metadata names the MCP resource and Better Auth as its server", () => {
    expect(protectedResourceMetadata()).toMatchObject({ resource: `${adminOrigin()}/api/mcp`, authorization_servers: [`${adminOrigin()}/api/auth`] });
  });
});

describe("OAuth flow", () => {
  const origin = adminOrigin();
  const call = (path: string, init: RequestInit = {}) => auth.handler(new Request(`${origin}/api/auth${path}`, { ...init, headers: { origin, ...init.headers } }));

  it("registers a client, resumes after sign-in, asks for consent and issues a token that works at /api/mcp", async () => {
    await makeUser("marta", { name: "Marta Zupan", sections: ["dogodki"], requiresApproval: true });
    // The plugin seeds this row once per process (lib/auth.ts resources); resetDb removed it.
    await db.insert(schema.oauthResource).values({ id: "mcp", identifier: mcpResource(), name: "MCP" }).onConflictDoNothing();

    // Dynamic client registration (no session), as Claude does.
    const reg = await call("/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
    });
    expect(reg.status).toBeLessThan(300);
    const { client_id } = await reg.json();

    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const q = new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "xyz",
      scope: "openid profile email offline_access",
      resource: mcpResource(),
    });

    // Signed out: to /prijava with the signed request; after sign-in, back to authorize.
    const first = await call(`/oauth2/authorize?${q}`, { redirect: "manual" });
    const login = new URL(first.headers.get("location")!, origin);
    expect(login.pathname).toBe("/prijava");
    const back = oauthReturnPath(login.searchParams)!;
    expect(back).toMatch(/^\/api\/auth\/oauth2\/authorize\?/);
    expect(back).not.toContain("sig=");

    // The magic link carries the way back.
    await auth.api.signInMagicLink({ body: { email: "marta@example.com", callbackURL: back }, headers: new Headers() });
    const mail = devOutbox()[0].text;
    const link = new URL(/https?:\/\/\S+\/prijava\/potrdi\?\S+/.exec(mail)![0]);
    expect(link.searchParams.get("next")).toBe(back);
    const verified = await verifyMagicLink(link.searchParams.get("token")!, new Headers(), link.searchParams.get("next"));
    const afterLogin = new URL(verified.headers.get("location")!, origin);
    expect(afterLogin.pathname + afterLogin.search).toBe(back);
    const cookie = verified.headers.get("set-cookie")!.split(";")[0];

    // Authorize again with the session: to the consent screen.
    const second = await auth.handler(new Request(new URL(back, origin), { headers: { cookie } }));
    const consentUrl = new URL(second.headers.get("location")!, origin);
    expect(consentUrl.pathname).toBe("/prijava/dovoli");

    const consent = await call("/oauth2/consent", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ accept: true, oauth_query: consentUrl.searchParams.toString() }),
    });
    expect(consent.status).toBe(200);
    const redirect = new URL((await consent.json()).url);
    expect(redirect.origin + redirect.pathname).toBe("https://claude.ai/api/mcp/auth_callback");
    expect(redirect.searchParams.get("state")).toBe("xyz");
    const code = redirect.searchParams.get("code")!;

    const tokenRes = await call("/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        client_id,
        code_verifier: verifier,
        resource: mcpResource(),
      }),
    });
    expect(tokenRes.status).toBe(200);
    const tokens = await tokenRes.json();
    expect(tokens.access_token).toBeTruthy();

    expect((await actorFromToken(tokens.access_token))?.id).toBe("marta");
    const res = await handleMcp(mcpRequest(INIT, tokens.access_token));
    expect(res.status).toBe(200);
  });

  it("serves authorization-server metadata with registration and PKCE", async () => {
    const res = await auth.api.getOAuthServerConfig({ asResponse: false });
    expect(res.issuer).toBe(`${origin}/api/auth`);
    expect(res.registration_endpoint).toBe(`${origin}/api/auth/oauth2/register`);
    expect(res.code_challenge_methods_supported).toContain("S256");
  });
});

describe("tools", () => {
  it("every registered action has a description", () => {
    const missing = listActions().filter((n) => !n.startsWith("test.") && !ACTION_DESCRIPTIONS[n]);
    expect(missing).toEqual([]);
  });

  it("list_actions shows only what the person may do, with JSON Schemas", async () => {
    const marta = await makeUser("marta", { sections: ["dogodki"], requiresApproval: true });
    const names = actionsFor(marta).map((a) => a.name);
    expect(names).toContain("event.save");
    expect(names).not.toContain("event.delete");
    expect(names).not.toContain("intention.add");
    expect(names).not.toContain("person.invite");

    const client = await connect(marta);
    const list = json(await client.callTool({ name: "list_actions", arguments: {} }));
    const save = list.find((a: { name: string }) => a.name === "event.save");
    expect(save.needsApproval).toBe(true);
    expect(save.payloadSchema.properties.title.type).toBe("string");
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("approve_change");

    const blaz = await makeUser("blaz", { isOwner: true });
    const all = actionsFor(blaz).map((a) => a.name);
    expect(all).toEqual(expect.arrayContaining(["event.delete", "person.invite", "content.save", "intention.add"]));
  });

  it("perform_action applies through the engine (history), and undo_last takes it back", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    const client = await connect(blaz);
    const r = json(await client.callTool({ name: "perform_action", arguments: { name: "event.save", payload: EVENT } }));
    expect(r).toMatchObject({ ok: true, status: "applied" });
    expect(await db.select().from(schema.events)).toHaveLength(1);
    const [h] = await db.select().from(schema.history);
    expect(h).toMatchObject({ userId: "blaz", action: "event.save", label: "Nov dogodek: Srečanje ključarjev" });

    const u = json(await client.callTool({ name: "undo_last", arguments: {} }));
    expect(u.undone).toBe("Nov dogodek: Srečanje ključarjev");
    expect(await db.select().from(schema.events)).toHaveLength(0);
  });

  it("a helper's change waits for approval; the owner approves it over MCP", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    const marta = await makeUser("marta", { sections: ["dogodki"], requiresApproval: true });
    const r = json(await (await connect(marta)).callTool({ name: "perform_action", arguments: { name: "event.save", payload: EVENT } }));
    expect(r).toMatchObject({ ok: true, status: "pending" });
    expect(await db.select().from(schema.events)).toHaveLength(0);

    const owner = await connect(blaz);
    const pending = json(await owner.callTool({ name: "list_pending", arguments: {} }));
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ action: "event.save", by: "marta" });
    const a = json(await owner.callTool({ name: "approve_change", arguments: { changeRequestId: pending[0].changeRequestId } }));
    expect(a.status).toBe("applied");
    expect(await db.select().from(schema.events)).toHaveLength(1);
  });

  it("forbidden, unknown and invalid changes come back as readable errors", async () => {
    const ana = await makeUser("ana", { sections: ["verouk"] });
    const client = await connect(ana);
    const forbidden = await client.callTool({ name: "perform_action", arguments: { name: "event.save", payload: EVENT } });
    expect(forbidden.isError).toBe(true);
    expect(text(forbidden)).toContain("ni v vašem dostopu");

    const unknown = await client.callTool({ name: "perform_action", arguments: { name: "mass.explode", payload: {} } });
    expect(unknown.isError).toBe(true);
    expect(text(unknown)).toContain("Neznano dejanje");

    const blaz = await makeUser("blaz", { isOwner: true });
    const invalid = await (await connect(blaz)).callTool({ name: "perform_action", arguments: { name: "event.save", payload: { ...EVENT, title: "" } } });
    expect(invalid.isError).toBe(true);
    expect(text(invalid)).toBe("Vpišite naslov.");
    expect(await db.select().from(schema.events)).toHaveLength(0);
  });

  it("get_overview gives the assistant's context: the person's own access and data", async () => {
    const ana = await makeUser("ana", { name: "Ana Rozman", sections: ["verouk"] });
    const o = json(await (await connect(ana)).callTool({ name: "get_overview", arguments: {} }));
    expect(o.data.me).toMatchObject({ name: "Ana Rozman", isOwner: false, sections: ["verouk"] });
    expect(o.data.lessons).toBeDefined();
    expect(o.data.masses).toBeUndefined();
    expect(o.data.people).toBeUndefined();
    expect(o.guide.length).toBeGreaterThan(0);
  });

  it("list_content and get_content only for the person's content types", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    const at = new Date();
    await db.insert(schema.content).values({ id: "a1", type: "article", slug: "a1", data: { _id: "a1", _type: "article", title: "Romanje" }, published: true, sort: 0, createdAt: at, updatedAt: at });
    const owner = await connect(blaz);
    const types = json(await owner.callTool({ name: "list_content", arguments: {} }));
    expect(types.find((t: { type: string }) => t.type === "article").count).toBe(1);
    const list = json(await owner.callTool({ name: "list_content", arguments: { type: "article" } }));
    expect(list[0]).toMatchObject({ id: "a1", title: "Romanje", published: true });
    const doc = json(await owner.callTool({ name: "get_content", arguments: { id: "a1" } }));
    expect(doc.data.title).toBe("Romanje");
    expect(doc.fields.some((f: { name: string }) => f.name === "title")).toBe(true);

    const ana = await makeUser("ana", { sections: ["verouk"] });
    const denied = await (await connect(ana)).callTool({ name: "get_content", arguments: { id: "a1" } });
    expect(denied.isError).toBe(true);
  });
});
