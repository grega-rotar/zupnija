/**
 * http2Get: the HTTP/2 GET hozana gets instead of fetch (Cloudflare
 * challenges fetch's HTTP/1.1). Against a local cleartext HTTP/2 server.
 */
import http2 from "node:http2";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HOZANA_HEADERS, http2Get } from "./http";

let server: http2.Http2Server;
let origin = "";
const seen: http2.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = http2.createServer();
  server.on("stream", (stream, headers) => {
    seen.push(headers);
    if (headers[":path"] === "/slow") return; // never answers
    if (headers[":path"] === "/missing") return stream.respond({ ":status": 404 }), stream.end();
    stream.respond({ ":status": 200, "content-type": "application/json" });
    stream.end(JSON.stringify({ path: headers[":path"] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("http2Get [unit]", () => {
  it("returns a Response with status and body, sending the path, query and headers", async () => {
    const res = await http2Get(`${origin}/api.php?kaj=bb&skofija=ljubljana`, { headers: HOZANA_HEADERS, timeoutMs: 2000 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ path: "/api.php?kaj=bb&skofija=ljubljana" });
    expect(seen.at(-1)?.["user-agent"]).toBe(HOZANA_HEADERS["User-Agent"]);
  });

  it("a non-2xx is a Response, not an error", async () => {
    expect((await http2Get(`${origin}/missing`, { timeoutMs: 2000 })).status).toBe(404);
  });

  it("rejects with a TimeoutError when the server does not answer in time", async () => {
    await expect(http2Get(`${origin}/slow`, { timeoutMs: 100 })).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("rejects when it cannot connect", async () => {
    await expect(http2Get("http://127.0.0.1:1/", { timeoutMs: 2000 })).rejects.toThrow();
  });
});
