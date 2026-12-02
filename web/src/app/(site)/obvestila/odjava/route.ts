/**
 * The personal link in every newsletter mail (PRD US-005, US-006), and the
 * List-Unsubscribe URL. A route handler, not a page, because mail programs'
 * one-click unsubscribe (RFC 8058) POSTs here with a multipart or urlencoded
 * body, which a page would take for a server action.
 *
 *   GET  ?token=…              → 303 to /obvestila/nastavitve (keep or turn off each list)
 *   GET  ?token=…&seznam=…     → that list off first ("mesecna" | "tedenska"), then the same page
 *   POST ?token=…[&seznam=…]   → one-click: that list off (or everything), 200
 */
import { listFromParam, unsubscribe } from "@/lib/newsletter/service";

const params = (req: Request) => new URL(req.url).searchParams;

export async function GET(req: Request): Promise<Response> {
  const q = params(req);
  const token = q.get("token") ?? "";
  const list = listFromParam(q.get("seznam"));
  if (list) await unsubscribe(token, list);
  const to = `/obvestila/nastavitve?token=${encodeURIComponent(token)}${list ? `&izklopljeno=${q.get("seznam")}` : ""}`;
  // Relative, so it works behind the proxy on any host.
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store" } });
}

export async function POST(req: Request): Promise<Response> {
  const q = params(req);
  const result = await unsubscribe(q.get("token"), listFromParam(q.get("seznam")));
  return new Response(result === "done" ? "Odjavljeni ste." : "Povezava ni veljavna.", {
    status: result === "done" ? 200 : 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
