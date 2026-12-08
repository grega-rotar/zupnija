/**
 * GET from hozana.si over HTTP/2.
 *
 * hozana is behind Cloudflare, which answers Node's fetch (undici, HTTP/1.1)
 * from our server with a 403 "Just a moment…" challenge, User-Agent or not,
 * while the same request over HTTP/2 gets 200 (tested from t4a, Dec 2026).
 * fetch has no HTTP/2, so this uses node:http2. Tests keep going through
 * fetch, so they can stub it.
 */
import http2 from "node:http2";

export const HOZANA_HEADERS = { "User-Agent": "zupnija-pirnice.si (+https://zupnija-pirnice.si)" };

export function hozanaGet(url: string, timeoutMs: number): Promise<Response> {
  if (process.env.VITEST) return fetch(url, { headers: HOZANA_HEADERS, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  return http2Get(url, { headers: HOZANA_HEADERS, timeoutMs });
}

/** One GET over its own HTTP/2 connection; rejects on a connection error or after `timeoutMs`. */
export function http2Get(url: string, { headers = {}, timeoutMs }: { headers?: Record<string, string>; timeoutMs: number }): Promise<Response> {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const session = http2.connect(u.origin);
    let done = false;
    const finish = (err: Error | null, res?: Response) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      session.close();
      if (err) {
        session.destroy();
        reject(err);
      } else resolve(res!);
    };
    const timer = setTimeout(() => finish(new DOMException("The operation timed out.", "TimeoutError")), timeoutMs);
    session.on("error", (err) => finish(err));

    const req = session.request({ ":method": "GET", ":path": u.pathname + u.search, accept: "*/*", ...headers });
    req.on("error", (err) => finish(err));
    req.on("response", (h) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const status = Number(h[":status"]);
        const type = h["content-type"];
        finish(null, new Response(status === 204 || status === 304 ? null : Buffer.concat(chunks), { status, headers: type ? { "content-type": String(type) } : {} }));
      });
    });
    req.end();
  });
}
