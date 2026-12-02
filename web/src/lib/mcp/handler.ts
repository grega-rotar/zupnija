/**
 * /api/mcp: Streamable HTTP, stateless. Every request carries its bearer
 * token, gets its own server for that actor and is answered with JSON, so
 * nothing is kept between requests (and a revoked token stops at once).
 */
import "server-only";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { db as defaultDb, type Db } from "@/db";
import { actorFromToken, bearerToken, unauthorized } from "./auth";
import { createMcpServer } from "./server";

export async function handleMcp(req: Request, dbx: Db = defaultDb): Promise<Response> {
  const token = bearerToken(req.headers.get("authorization"));
  const actor = await actorFromToken(token, dbx);
  if (!actor) return unauthorized(!!token);

  const server = createMcpServer(actor, dbx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}
