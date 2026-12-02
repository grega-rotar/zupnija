/**
 * Sign-in for the editor (admin.<domain>): Better Auth on our Postgres schema.
 *
 * Invite only. Users are created by the priest (people/invite), never here:
 * magic links go only to existing, enabled users (unknown addresses get the
 * same success response and no email), Google sign-in links to an existing
 * user by email and never signs up, and a disabled user gets no session.
 *
 * The same server is the OAuth 2.1 authorization server for AI connectors
 * (MCP at /api/mcp, see lib/mcp): dynamic client registration, PKCE, opaque
 * access tokens. Authorizing needs an editor session, so a connector signs in
 * through the usual /prijava, and the consent screen is /prijava/dovoli.
 */
import "server-only";
import { createHash } from "node:crypto";
import { oauthProvider } from "@better-auth/oauth-provider";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { eq } from "drizzle-orm";
import { db, schema, type Db, type Tx } from "@/db";
import { sendMail } from "@/lib/mail";

const DAY = 60 * 60 * 24;

/** Origin of the editor, e.g. https://admin.zupnija-pirnice.si. */
export function adminOrigin(): string {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL.replace(/\/$/, "");
  if (process.env.ADMIN_HOST) return `https://${process.env.ADMIN_HOST}`;
  return "http://admin.localhost:3000";
}

/** The MCP endpoint, as the resource its access tokens are issued for. */
export const mcpResource = () => `${adminOrigin()}/api/mcp`;
/** The authorization server's issuer: Better Auth's base URL. */
export const oauthIssuer = () => `${adminOrigin()}/api/auth`;

const AUTHORIZE = "/api/auth/oauth2/authorize";
/** Parameters the plugin adds when it sends the browser to /prijava (signature, expiry). */
const SIGNED = new Set(["sig", "exp", "ba_iat", "ba_param", "ba_pl"]);

/** prompt values that sent the browser to /prijava; once signed in they are satisfied. */
const LOGIN_PROMPTS = new Set(["login", "create", "select_account"]);

/**
 * Where to go after signing in, from the query the OAuth plugin sends to
 * /prijava: the same authorize request again, now with a session (it then
 * shows the consent screen). The signature, max_age and the sign-in prompts
 * are dropped so the repeated request does not ask for a sign-in once more;
 * prompt=consent stays, so a client that asks for consent again still gets
 * the consent screen. null when the query is not from the plugin.
 */
export function oauthReturnPath(params: URLSearchParams): string | null {
  if (!params.get("client_id") || !params.get("sig")) return null;
  const q = new URLSearchParams();
  for (const [k, v] of params) {
    if (SIGNED.has(k) || k === "max_age" || k === "error") continue;
    if (k === "prompt") {
      const rest = v.split(" ").filter((x) => x && !LOGIN_PROMPTS.has(x));
      if (rest.length) q.append(k, rest.join(" "));
      continue;
    }
    q.append(k, v);
  }
  return `${AUTHORIZE}?${q}`;
}

/**
 * Who receives the access when the person clicks "Dovoli": the host of the
 * signed request's redirect_uri. Any client may register itself under any
 * name, so the consent screen shows this address too. null when unusable.
 */
export function redirectTarget(uri: string | null): string | null {
  if (!uri) return null;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return null;
  }
  const loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  if ((u.protocol !== "https:" && u.protocol !== "http:") || loopback) return "aplikacija na tem računalniku";
  return u.host;
}

/** A path followed after sign-in: Domov or an OAuth authorize request; anything else becomes "/". */
export function safeReturnPath(path: string | null | undefined): string {
  if (!path) return "/";
  return path === "/" || (path.startsWith(`${AUTHORIZE}?`) && !/[\\\s]/.test(path)) ? path : "/";
}

/** Where a magic link lands; that route hands the token (and the return path) to Better Auth. */
export function magicLinkUrl(token: string, next: string | null = "/"): string {
  const url = `${adminOrigin()}/prijava/potrdi?token=${encodeURIComponent(token)}`;
  const back = safeReturnPath(next);
  return back === "/" ? url : `${url}&next=${encodeURIComponent(back)}`;
}

/** SHA-256, base64url: how OAuth tokens and codes are stored (lib/mcp/auth.ts finds tokens by it). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

async function findUserByEmail(email: string) {
  const [u] = await db.select().from(schema.user).where(eq(schema.user.email, email.trim().toLowerCase()));
  return u ?? null;
}

async function sendSignInLink(email: string, token: string, verifyUrl: string): Promise<void> {
  const u = await findUserByEmail(email);
  // Unknown or disabled: send nothing, answer the same (no address probing).
  if (!u || u.disabledAt) return;
  // Signing in for an AI connector: the link returns to its authorize step.
  const url = magicLinkUrl(token, new URL(verifyUrl).searchParams.get("callbackURL"));
  await sendMail({
    to: u.email,
    subject: "Prijava v urejanje — Župnija Pirniče",
    text: [
      `Pozdravljeni${u.name ? `, ${u.name}` : ""}!`,
      "",
      "Za prijavo v urejanje spletne strani Župnije Pirniče odprite to povezavo:",
      url,
      "",
      "Povezava velja 15 minut in jo lahko uporabite samo enkrat.",
      "Če prijave niste zahtevali vi, to sporočilo preprosto prezrite.",
    ].join("\n"),
  });
}

const google =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          disableSignUp: true,
          prompt: "select_account" as const,
        },
      }
    : undefined;

export const googleEnabled = Boolean(google);

/** Parish columns on `user`; readable from the session, never set by sign-in. */
const parishFields = {
  title: { type: "string", required: false, input: false },
  short: { type: "string", required: false, input: false },
  isOwner: { type: "boolean", required: false, input: false },
  requiresApproval: { type: "boolean", required: false, input: false },
  bigText: { type: "boolean", required: false, input: false },
  invitedAt: { type: "date", required: false, input: false },
  disabledAt: { type: "date", required: false, input: false },
  lastSeenAt: { type: "date", required: false, input: false },
} as const;

export const auth = betterAuth({
  baseURL: adminOrigin(),
  basePath: "/api/auth",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      oauthClient: schema.oauthClient,
      oauthResource: schema.oauthResource,
      oauthClientResource: schema.oauthClientResource,
      oauthRefreshToken: schema.oauthRefreshToken,
      oauthAccessToken: schema.oauthAccessToken,
      oauthConsent: schema.oauthConsent,
      oauthClientAssertion: schema.oauthClientAssertion,
    },
  }),
  user: { additionalFields: parishFields },
  session: { expiresIn: 30 * DAY, updateAge: DAY },
  account: {
    // An invited user (no account row yet) may sign in with a Google account
    // whose verified email matches; the user row itself is never created here.
    accountLinking: { enabled: true, requireLocalEmailVerified: false, updateUserInfoOnLink: false },
  },
  socialProviders: google,
  plugins: [
    magicLink({
      expiresIn: 15 * 60,
      disableSignUp: true,
      sendMagicLink: ({ email, token, url }) => sendSignInLink(email, token, url),
    }),
    oauthProvider({
      loginPage: "/prijava",
      consentPage: "/prijava/dovoli",
      // Opaque tokens, looked up in the database on every MCP request, so
      // taking access away stops a connector at once.
      disableJwtPlugin: true,
      storeTokens: { hash: (token) => hashToken(token) },
      // AI clients (Claude, ChatGPT …) register themselves as public clients
      // with PKCE. A client alone gets nothing: tokens need a signed-in
      // editor's consent.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // Native clients (Claude Desktop, Cursor) register loopback callbacks without application_type.
      clientRegistrationDefaultApplicationType: "infer",
      resources: [{ identifier: mcpResource(), name: "Urejanje Župnije Pirniče" }],
      clientRegistrationDefaultResources: [mcpResource()],
      grantTypes: ["authorization_code", "refresh_token"],
      accessTokenExpiresIn: 60 * 60,
      refreshTokenExpiresIn: 30 * DAY,
    }),
  ],
  databaseHooks: {
    user: {
      // Never auto-create users, whatever path tries to.
      create: { before: async () => false },
    },
    session: {
      create: {
        before: async (s) => {
          const [u] = await db.select({ disabledAt: schema.user.disabledAt }).from(schema.user).where(eq(schema.user.id, s.userId));
          return Boolean(u && !u.disabledAt);
        },
        after: async (s) => {
          await db.update(schema.user).set({ lastSeenAt: new Date() }).where(eq(schema.user.id, s.userId));
        },
      },
    },
  },
});

/**
 * Use a magic-link token (from /prijava/potrdi). The response sets the session
 * cookie and redirects to `/` (or `next`, see safeReturnPath), or to
 * `/prijava?error=INVALID_TOKEN` when the link was already used or has expired.
 */
export async function verifyMagicLink(token: string, headers: Headers, next: string | null = "/"): Promise<Response> {
  const url = new URL("/api/auth/magic-link/verify", adminOrigin());
  url.searchParams.set("token", token);
  url.searchParams.set("callbackURL", safeReturnPath(next));
  url.searchParams.set("errorCallbackURL", "/prijava");
  return auth.handler(new Request(url, { headers }));
}

/** Sign a user out everywhere (access revoked or changed), AI connectors included. */
export async function revokeSessions(dbx: Db | Tx, userId: string): Promise<void> {
  await dbx.delete(schema.session).where(eq(schema.session.userId, userId));
  await revokeOAuthTokens(dbx, userId);
}

/** Delete a user's OAuth access and refresh tokens; their AI connectors must authorize again. */
export async function revokeOAuthTokens(dbx: Db | Tx, userId: string): Promise<void> {
  await dbx.delete(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, userId));
  await dbx.delete(schema.oauthRefreshToken).where(eq(schema.oauthRefreshToken.userId, userId));
}

/** Better Auth error codes (?error=…) as the login screen shows them. */
export function loginErrorMessage(code: string | undefined | null): string | null {
  if (!code) return null;
  switch (code.toLowerCase()) {
    case "invalid_token":
      return "Povezava je že bila uporabljena. Zahtevajte novo.";
    case "signup_disabled":
    case "new_user_signup_disabled":
    case "account_not_linked":
    case "unable_to_link_account":
    case "failed_to_create_session":
    case "unable_to_create_session":
      return "Ta e-pošta nima dostopa. Prosite župnika za povabilo.";
    case "access_denied":
      return "Prijava z Googlom je bila preklicana.";
    default:
      return "Prijava ni uspela. Poskusite znova.";
  }
}
