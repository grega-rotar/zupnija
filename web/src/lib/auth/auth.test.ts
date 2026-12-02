/** Sign-in rules (US-002) and session revocation (US-011). */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { auth, loginErrorMessage, oauthReturnPath, redirectTarget, revokeSessions, safeReturnPath, verifyMagicLink } from "@/lib/auth";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { makeUser, resetDb } from "@/test/db";

delete process.env.RESEND_API_KEY;

const send = (email: string) => auth.api.signInMagicLink({ body: { email }, headers: new Headers() });
const tokenFrom = (text: string) => /[?&]token=([^\s&]+)/.exec(text)?.[1] ?? "";

beforeEach(async () => {
  await resetDb();
  clearDevOutbox();
});

describe("magic link, invite only", () => {
  it("sends exactly one email to an existing user, linking to /prijava/potrdi, valid 15 minutes", async () => {
    await makeUser("marta", { name: "Marta Zupan" });
    const res = await send("marta@example.com");
    expect(res).toEqual({ status: true });

    const mails = devOutbox();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe("marta@example.com");
    expect(mails[0].text).toMatch(/\/prijava\/potrdi\?token=\w+/);

    const [v] = await db.select().from(schema.verification);
    const minutes = (v.expiresAt.getTime() - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
  });

  it("sends nothing to an unknown address, with the same response", async () => {
    const res = await send("nekdo@example.com");
    expect(res).toEqual({ status: true });
    expect(devOutbox()).toHaveLength(0);
  });

  it("sends nothing to a disabled user", async () => {
    await makeUser("tone");
    await db.update(schema.user).set({ disabledAt: new Date() }).where(eq(schema.user.id, "tone"));
    expect(await send("tone@example.com")).toEqual({ status: true });
    expect(devOutbox()).toHaveLength(0);
  });

  it("a link works once: session + lastSeenAt, then the reused-link message and no session", async () => {
    await makeUser("marta");
    await send("marta@example.com");
    const token = tokenFrom(devOutbox()[0].text);

    const first = await verifyMagicLink(token, new Headers());
    expect(first.status).toBe(302);
    expect(new URL(first.headers.get("location")!).pathname).toBe("/");
    expect(first.headers.get("set-cookie")).toContain("better-auth.session_token");
    expect(await db.select().from(schema.session)).toHaveLength(1);
    const [u] = await db.select().from(schema.user).where(eq(schema.user.id, "marta"));
    expect(u.lastSeenAt).not.toBeNull();

    const second = await verifyMagicLink(token, new Headers());
    const loc = new URL(second.headers.get("location")!);
    expect(loc.pathname).toBe("/prijava");
    expect(loginErrorMessage(loc.searchParams.get("error"))).toBe("Povezava je že bila uporabljena. Zahtevajte novo.");
    expect(await db.select().from(schema.session)).toHaveLength(1);
  });

  it("a user disabled after the link was sent gets no session", async () => {
    await makeUser("marta");
    await send("marta@example.com");
    await db.update(schema.user).set({ disabledAt: new Date() }).where(eq(schema.user.id, "marta"));

    const res = await verifyMagicLink(tokenFrom(devOutbox()[0].text), new Headers());
    const loc = new URL(res.headers.get("location")!);
    expect(loginErrorMessage(loc.searchParams.get("error"))).toBe("Ta e-pošta nima dostopa. Prosite župnika za povabilo.");
    expect(await db.select().from(schema.session)).toHaveLength(0);
  });
});

describe("return after sign-in (AI connectors)", () => {
  it("oauthReturnPath: the authorize request again, without the signature, sign-in prompts and max_age", () => {
    const q = new URLSearchParams("client_id=c1&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&state=s&prompt=login&max_age=0&exp=1&ba_iat=2&ba_param=client_id&sig=abc");
    const p = oauthReturnPath(q)!;
    const u = new URL(p, "https://x");
    expect(u.pathname).toBe("/api/auth/oauth2/authorize");
    expect([...u.searchParams.keys()].sort()).toEqual(["client_id", "redirect_uri", "state"]);
    expect(u.searchParams.get("redirect_uri")).toBe("https://claude.ai/cb");
    const again = new URL(oauthReturnPath(new URLSearchParams("client_id=c1&prompt=login%20consent&sig=abc"))!, "https://x");
    expect(again.searchParams.get("prompt")).toBe("consent");
    expect(oauthReturnPath(new URLSearchParams("client_id=c1"))).toBeNull();
    expect(oauthReturnPath(new URLSearchParams("error=x"))).toBeNull();
  });

  it("redirectTarget: the address that receives the access, shown on the consent screen", () => {
    expect(redirectTarget("https://claude.ai/api/mcp/auth_callback")).toBe("claude.ai");
    expect(redirectTarget("https://evil.example:8443/cb")).toBe("evil.example:8443");
    expect(redirectTarget("http://127.0.0.1:33418/callback")).toBe("aplikacija na tem računalniku");
    expect(redirectTarget("cursor://anysphere.cursor-retrieval/oauth/callback")).toBe("aplikacija na tem računalniku");
    expect(redirectTarget(null)).toBeNull();
    expect(redirectTarget("not a url")).toBeNull();
  });

  it("safeReturnPath keeps only Domov and authorize requests", () => {
    expect(safeReturnPath("/api/auth/oauth2/authorize?client_id=c")).toBe("/api/auth/oauth2/authorize?client_id=c");
    for (const bad of [null, "", "https://evil.example/", "//evil.example/x", "/api/auth/sign-out", "/api/auth/oauth2/authorizeX?a", "/teden"])
      expect(safeReturnPath(bad)).toBe("/");
  });

  it("a magic link for a connector returns to its authorize step; a foreign callback is ignored", async () => {
    await makeUser("marta");
    const back = "/api/auth/oauth2/authorize?client_id=c1&state=s";
    await auth.api.signInMagicLink({ body: { email: "marta@example.com", callbackURL: back }, headers: new Headers() });
    const link = new URL(/https?:\/\/\S+\/prijava\/potrdi\?\S+/.exec(devOutbox()[0].text)![0]);
    expect(link.searchParams.get("next")).toBe(back);
    const res = await verifyMagicLink(link.searchParams.get("token")!, new Headers(), link.searchParams.get("next"));
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname + loc.search).toBe(back);

    clearDevOutbox();
    await auth.api.signInMagicLink({ body: { email: "marta@example.com", callbackURL: "/teden" }, headers: new Headers() });
    expect(devOutbox()[0].text).not.toContain("next=");
  });
});

describe("revokeSessions", () => {
  it("deletes every session of that user and no one else's", async () => {
    await makeUser("marta");
    await makeUser("ana");
    const later = new Date(Date.now() + 86400_000);
    await db.insert(schema.session).values([
      { id: "s1", token: "t1", userId: "marta", expiresAt: later },
      { id: "s2", token: "t2", userId: "marta", expiresAt: later },
      { id: "s3", token: "t3", userId: "ana", expiresAt: later },
    ]);

    await db.insert(schema.oauthClient).values({ id: "c1", clientId: "c1", redirectUris: ["https://claude.ai/cb"] });
    await db.insert(schema.oauthAccessToken).values([
      { id: "a1", token: "h1", clientId: "c1", userId: "marta", scopes: [], expiresAt: later },
      { id: "a2", token: "h2", clientId: "c1", userId: "ana", scopes: [], expiresAt: later },
    ]);

    await revokeSessions(db, "marta");

    const left = await db.select().from(schema.session);
    expect(left.map((s) => s.id)).toEqual(["s3"]);
    // AI connectors lose access too.
    expect((await db.select().from(schema.oauthAccessToken)).map((t) => t.id)).toEqual(["a2"]);
  });
});
