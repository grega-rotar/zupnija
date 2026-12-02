/**
 * MCP endpoint for AI connectors (Claude, ChatGPT …) on the admin host:
 * OAuth bearer token → the editor's actor → tools that run engine actions.
 * See lib/mcp and docs/TECHNICAL.md ("AI connector (MCP)").
 */
import "@/lib/admin/next";
import "@/lib/admin/registry";
import { handleMcp } from "@/lib/mcp/handler";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => handleMcp(req);
export const POST = (req: Request) => handleMcp(req);
export const DELETE = (req: Request) => handleMcp(req);
