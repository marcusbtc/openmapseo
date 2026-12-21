import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";

import { siteOrigin, sitePage } from "./site-server";

describe("site server", () => {
  it("is off until a port is configured", () => {
    assert.equal(siteOrigin(undefined), null);
    assert.equal(siteOrigin(""), null);
  });

  it("listens only on the loopback address", () => {
    assert.equal(siteOrigin("4321"), "http://127.0.0.1:4321");
    assert.equal(siteOrigin(" 4321 "), "http://127.0.0.1:4321");
  });

  it("rejects values that are not a port", () => {
    for (const value of ["0", "65536", "abc", "43.21", "http://example.com", "-1"]) assert.equal(siteOrigin(value), null, value);
  });

  it("relays the page body and status and never lets it be cached", async () => {
    const server = createServer((request, response) => {
      response.writeHead(request.url === "/pt" ? 200 : 404, { "content-type": "text/html; charset=utf-8", "set-cookie": "leak=1" });
      response.end(`<h1>${request.url}</h1>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const page = await sitePage(origin, "/pt");
      assert.equal(page.status, 200);
      assert.equal(await page.text(), "<h1>/pt</h1>");
      assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
      assert.match(page.headers.get("cache-control") ?? "", /no-store/);
      assert.equal(page.headers.get("set-cookie"), null);
      assert.equal((await sitePage(origin, "/nope")).status, 404);
    } finally {
      server.close();
    }
  });
});
