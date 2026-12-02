/** OpenID discovery for the issuer https://<admin host>/api/auth (some MCP clients try it first). */
import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

export const GET = oauthProviderOpenIdConfigMetadata(auth);

export const dynamic = "force-dynamic";
