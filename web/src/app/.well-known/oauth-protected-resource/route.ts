/**
 * Protected-resource metadata (RFC 9728) for /api/mcp, also at the root for
 * clients that do not append the resource's path.
 */
import { protectedResourceMetadata } from "@/lib/mcp/auth";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(protectedResourceMetadata(), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
