/**
 * AI connector (MCP): the bearer-token guard, the whole OAuth flow (dynamic
 * registration, sign-in resume, consent, PKCE token) and the tools, which run
 * the same engine actions as the screens.
 */
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import "@/lib/admin/registry";
import { listActions } from "@/lib/admin/engine";
import type { Actor } from "@/lib/admin/sections";
import { adminOrigin, auth, hashToken, mcpResource, oauthReturnPath, verifyMagicLink } from "@/lib/auth";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { makeUser, resetDb } from "@/test/db";
import { setNow } from "@/lib/clock";
import { resetHozanaMemory } from "@/lib/liturgy/hozana";
import hozana from "@/lib/liturgy/__fixtures__/osnovni_podatki.json";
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

// ── US-017: everything the December 2026 meeting added ──────────────────────
describe("the meeting's changes over MCP (US-017)", () => {
  const NEW_ACTIONS = ["settings.birma", "calendar.setPdf", "bulletin.setGoLive", "event.signup", "group.signup", "group.category", "person.visibility", "church.acceptsIntentions", "catechesisGroup.update"];
  const PDF = `file-${"d".repeat(40)}-pdf`;

  beforeEach(async () => {
    setNow("2026-12-02T10:00:00+01:00");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(hozana), { status: 200 }));
    resetHozanaMemory();
  });
  afterEach(() => {
    setNow(process.env.TEST_NOW!);
    vi.unstubAllGlobals();
  });

  it("each new action has a description and comes in list_actions with a JSON Schema", async () => {
    for (const n of NEW_ACTIONS) expect(ACTION_DESCRIPTIONS[n], n).toBeTruthy();
    const blaz = await makeUser("blaz", { isOwner: true });
    const list = json(await (await connect(blaz)).callTool({ name: "list_actions", arguments: {} })) as { name: string; payloadSchema: { type: string; properties: object } }[];
    for (const n of NEW_ACTIONS) {
      const a = list.find((x) => x.name === n);
      expect(a, n).toBeDefined();
      expect(a!.payloadSchema.type).toBe("object");
      expect(Object.keys(a!.payloadSchema.properties).length).toBeGreaterThan(0);
    }
  });

  it("get_overview: birma, the next bulletin's go-live, subscribers, open signups, the pastoral year and its PDF, today's saint and thought", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    const at = new Date("2026-11-01T10:00:00Z");
    await db.insert(schema.bulletins).values({ periodStart: "2027-01-01", periodEnd: "2027-01-31", title: "Januar 2027", status: "published", publishedAt: at, goLiveAt: new Date("2026-12-27T06:00:00+01:00") });
    const sub = (email: string, m: boolean, w: boolean) => ({ email, token: `t-${email}`, status: "active" as const, consentAt: at, wantsMonthly: m, wantsWeekly: w });
    await db.insert(schema.newsletterSubscribers).values([sub("a@x.si", true, false), sub("b@x.si", true, false), sub("c@x.si", true, false), sub("d@x.si", false, true), sub("e@x.si", false, true), sub("f@x.si", true, true)]);
    const [ev] = await db.insert(schema.events).values({ title: "Oratorij 2027", date: "2027-07-05", time: "08:00", place: "Župnišče", season: "oratorij", signupOpen: true, signupDeadline: "2027-06-30" }).returning();
    await db.insert(schema.signups).values({ eventId: ev.id, name: "Ana Novak", email: "ana@example.com", people: 2, consentAt: at });
    await db.insert(schema.media).values({ id: PDF, kind: "file", path: "m/k.pdf", mime: "application/pdf", size: 1, sha256: "0" });
    await db.insert(schema.appSettings).values({ key: "calendar.pdf.2026-27", value: PDF });
    await db.insert(schema.churches).values({ slug: "sv-tomaz", name: "Cerkev sv. Tomaža", shortName: "Sv. Tomaž", acceptsIntentions: false });

    const o = json(await (await connect(blaz)).callTool({ name: "get_overview", arguments: {} }));
    expect(o.meeting).toMatchObject({
      birmaThisYear: false,
      nextBulletin: { title: "Januar 2027", goLiveAt: new Date("2026-12-27T06:00:00+01:00").toISOString() },
      subscribers: { monthly: 3, weekly: 2, both: 1 },
      signups: { events: [{ id: ev.id, title: "Oratorij 2027", deadline: "2027-06-30", signups: 1 }], groups: [] },
      koledar: { year: "2026/27", key: "2026-27", pdf: { fileId: PDF } },
      churches: [{ slug: "sv-tomaz", acceptsIntentions: false }],
    });
    // The hozana fixture has no 2 December: no day, so null (never an error).
    expect(o.meeting.liturgy).toBeNull();
    setNow("2026-10-28T10:00:00+01:00");
    const feast = json(await (await connect(blaz)).callTool({ name: "get_overview", arguments: {} }));
    expect(feast.meeting.liturgy).toMatchObject({ saint: "Sv. Simon in Juda Tadej, apostola", thought: expect.stringMatching(/^»Poklical je k sebi/) });
    setNow("2026-12-02T10:00:00+01:00");
    expect(o.data.events.find((e: { id: number }) => e.id === ev.id)).toMatchObject({ season: "oratorij", signupOpen: true, signupDeadline: "2027-06-30" });
    expect(o.data.bulletins.find((b: { title: string }) => b.title === "Januar 2027").goLiveAt).toBe(new Date("2026-12-27T06:00:00+01:00").toISOString());
  });

  it("settings.birma by the owner flips it, in history, and undo_last reverts it; a helper's goes to list_pending", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    const owner = await connect(blaz);
    const r = json(await owner.callTool({ name: "perform_action", arguments: { name: "settings.birma", payload: { on: true } } }));
    expect(r).toMatchObject({ ok: true, status: "applied" });
    expect(json(await owner.callTool({ name: "get_overview", arguments: {} })).meeting.birmaThisYear).toBe(true);
    const [h] = await db.select().from(schema.history).where(eq(schema.history.action, "settings.birma"));
    expect(h.label).toBe("Birma letos: vključeno");
    expect(json(await owner.callTool({ name: "undo_last", arguments: {} })).undone).toBe("Birma letos: vključeno");
    expect(json(await owner.callTool({ name: "get_overview", arguments: {} })).meeting.birmaThisYear).toBe(false);

    const marta = await makeUser("marta", { sections: ["zupnija"], requiresApproval: true });
    expect(json(await (await connect(marta)).callTool({ name: "perform_action", arguments: { name: "settings.birma", payload: { on: true } } }))).toMatchObject({ ok: true, status: "pending" });
    const pending = json(await owner.callTool({ name: "list_pending", arguments: {} }));
    expect(pending.map((p: { action: string }) => p.action)).toContain("settings.birma");
  });

  it("list_content and get_content return the new fields: group category, person show*, church acceptsIntentions", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    await db.insert(schema.churches).values({ slug: "sv-tomaz", name: "Cerkev sv. Tomaža", shortName: "Sv. Tomaž", acceptsIntentions: false });
    await db.insert(schema.content).values([
      { id: "g1", type: "parishGroup", slug: "zps", data: { _id: "g1", _type: "parishGroup", title: "ŽPS", category: "sveti" } },
      { id: "g2", type: "parishGroup", slug: "x", data: { _id: "g2", _type: "parishGroup", title: "Krasilci" } },
      { id: "p1", type: "person", slug: "m", data: { _id: "p1", _type: "person", name: "Marija Kos", email: "marija@example.com", showEmail: false, showPhone: true } },
      { id: "c1", type: "church", slug: "sv-tomaz", data: { _id: "c1", _type: "church", name: "Cerkev sv. Tomaža", slug: { current: "sv-tomaz" } } },
    ]);
    const owner = await connect(blaz);
    const groups = json(await owner.callTool({ name: "list_content", arguments: { type: "parishGroup" } }));
    expect(groups).toEqual(expect.arrayContaining([expect.objectContaining({ id: "g1", category: "sveti" }), expect.objectContaining({ id: "g2", category: "drugo", signupOpen: false })]));
    expect(json(await owner.callTool({ name: "get_content", arguments: { id: "p1" } })).data).toMatchObject({ showPhoto: false, showEmail: false, showPhone: true });
    expect(json(await owner.callTool({ name: "get_content", arguments: { id: "c1" } })).data.acceptsIntentions).toBe(false);
    expect(json(await owner.callTool({ name: "list_content", arguments: { type: "person" } }))[0]).toMatchObject({ showEmail: false });
  });

  it("docs/TECHNICAL.md (AI connector) and NAVODILA-ZA-UREJANJE.md describe every new action", () => {
    const docs = (f: string) => readFileSync(path.resolve(__dirname, "../../../../docs", f), "utf8");
    const tech = docs("TECHNICAL.md").split("### AI connector (MCP)")[1].split("### Environment variables")[0];
    const guide = docs("NAVODILA-ZA-UREJANJE.md");
    for (const n of NEW_ACTIONS) {
      expect(tech, n).toContain(`\`${n}\``);
      expect(guide, n).toContain(`\`${n}\``);
    }
  });

  it("the server instructions state the name rule, the last-Sunday rule and sv. Tomaž", async () => {
    const blaz = await makeUser("blaz", { isOwner: true });
    const i = (await connect(blaz)).getInstructions() ?? "";
    expect(i).toContain("»Župnija Pirniče« only");
    expect(i).toContain("last Sunday of the month before");
    expect(i).toContain("sv. Tomaža");
  });
});
