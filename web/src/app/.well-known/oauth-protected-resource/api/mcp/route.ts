/** Protected-resource metadata (RFC 9728) for https://<admin host>/api/mcp; the 401's WWW-Authenticate points here. */
import { protectedResourceMetadata } from "@/lib/mcp/auth";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(protectedResourceMetadata(), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
