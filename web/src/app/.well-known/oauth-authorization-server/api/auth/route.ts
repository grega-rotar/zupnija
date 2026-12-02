/** OAuth authorization-server metadata (RFC 8414) for the issuer https://<admin host>/api/auth. */
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

export const GET = oauthProviderAuthServerMetadata(auth);

export const dynamic = "force-dynamic";
