/**
 * OAuth authorization-server metadata (RFC 8414) at the root, for MCP clients
 * that look here rather than under the issuer's path (…/api/auth).
 */
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

export const GET = oauthProviderAuthServerMetadata(auth);

export const dynamic = "force-dynamic";
