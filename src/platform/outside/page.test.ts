import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import zlib from "node:zlib";

import { fakeInternet, PUBLIC_IP } from "./test-support";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { requestPage } = await import("./page");

const LIMIT = 1_500_000;
const HTML = { "Content-Type": "text/html" };
const TEXT = "<title>Padaria São João</title>";
const CUT = zlib.gzipSync(`<p>${"menu ".repeat(1_000)}</p>`);

const PAGES: Record<string, { headers?: Record<string, string>; status?: number; body?: string | Buffer; cut?: boolean }> = {
  "/plain": { headers: HTML, body: TEXT },
  "/gzip": { headers: { ...HTML, "Content-Encoding": "gzip" }, body: zlib.gzipSync(TEXT) },
  "/deflate": { headers: { ...HTML, "Content-Encoding": "deflate" }, body: zlib.deflateSync(TEXT) },
  "/br": { headers: { ...HTML, "Content-Encoding": "br" }, body: zlib.brotliCompressSync(TEXT) },
  "/latin-header": { headers: { "Content-Type": "text/html; charset=iso-8859-1" }, body: Buffer.from(TEXT, "latin1") },
  "/latin-page": { headers: HTML, body: Buffer.from(`<meta charset="windows-1252">${TEXT}`, "latin1") },
  "/unknown-charset": { headers: { "Content-Type": "text/html; charset=klingon" }, body: TEXT },
  "/long": { headers: HTML, body: "a".repeat(LIMIT * 2) },
  "/long-gzip": { headers: { ...HTML, "Content-Encoding": "gzip" }, body: zlib.gzipSync("a".repeat(LIMIT * 20)) },
  "/moved": { status: 301, headers: { Location: "/plain" }, body: "moved" },
  "/photo": { headers: { "Content-Type": "image/png" }, body: "png" },
  "/no-type": { body: TEXT },
  "/cut": { headers: HTML, body: "<p>first part", cut: true },
  "/cut-gzip": { headers: { ...HTML, "Content-Encoding": "gzip" }, body: CUT.subarray(0, 10), cut: true },
  "/silent": { headers: HTML, body: "", cut: false },
};

describe("a page outside the server", () => {
  const start = async (test: Parameters<typeof fakeInternet>[0]) => {
    const { lookup } = await fakeInternet(test, { "site.example": [PUBLIC_IP] }, (request, response) => {
      const { status = 200, headers, body, cut } = PAGES[request.url!]!;
      response.writeHead(status, headers);
      if (cut === undefined) return response.end(body);
      response.write(body || " ");
      if (cut) setTimeout(() => response.destroy(), 50);
    });
    return (path: string, options: { readable?: RegExp; timeout?: number } = {}) =>
      requestPage(new URL(`http://site.example${path}`), { headers: {}, lookup, readable: options.readable, signal: AbortSignal.timeout(options.timeout ?? 5_000) });
  };

  it("reads the text in the encoding and charset of the page", async (test) => {
    const get = await start(test);
    for (const path of ["/plain", "/gzip", "/deflate", "/br", "/latin-header", "/unknown-charset", "/no-type"]) assert.equal((await get(path)).body, TEXT, path);
    assert.match((await get("/latin-page")).body, /Padaria São João/);
  });

  it("stops reading at 1.5 MB, compressed or not", async (test) => {
    const get = await start(test);
    for (const path of ["/long", "/long-gzip"]) {
      const { body } = await get(path);
      assert.ok(body.length > LIMIT / 2 && body.length <= LIMIT, `${path} ${body.length}`);
    }
  });

  it("answers a redirect and a file without reading them", async (test) => {
    const get = await start(test);
    assert.deepEqual(await get("/moved"), { status: 301, type: "", location: "/plain", body: "" });
    assert.deepEqual(await get("/photo", { readable: /html/ }), { status: 200, type: "image/png", location: null, body: "" });
    assert.equal((await get("/no-type", { readable: /html/ })).body, TEXT);
  });

  it("ends when the connection is cut or the time is over", async (test) => {
    const get = await start(test);
    assert.equal((await get("/cut")).body, "<p>first part");
    await assert.rejects(get("/cut-gzip"), { code: "ECONNRESET" });
    await assert.rejects(get("/silent", { timeout: 200 }), { name: "AbortError" });
  });
});
