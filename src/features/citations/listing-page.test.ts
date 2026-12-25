import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { fakeInternet, PUBLIC_IP } from "@/platform/outside/test-support";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { readListingPage } = await import("./listing-page");

const NAMES = { "www.yelp.com": [PUBLIC_IP], "inside.yelp.com": ["10.0.0.5"], "directory.example": [PUBLIC_IP] };
const HTML = { "Content-Type": "text/html; charset=utf-8" };

describe("listing page of a directory", () => {
  const start = (test: Parameters<typeof fakeInternet>[0]) =>
    fakeInternet(test, NAMES, (request, response) => {
      if (request.url === "/moved") return void response.writeHead(302, { Location: "https://www.yelp.com/bakery" }).end();
      if (request.url === "/gone") return void response.writeHead(404, HTML).end("<p>Gone</p>");
      if (request.url === "/photo") return void response.writeHead(200, { "Content-Type": "image/png" }).end("png");
      if (request.url === "/long") return void response.writeHead(200, HTML).end("word ".repeat(400_000));
      response.writeHead(200, HTML).end("<h1>Bella Bakery</h1><script>track()</script><p>Main St, 100</p>");
    });

  it("reads the text of a page in a known directory", async (test) => {
    const { lookup, dialled } = await start(test);
    assert.equal(await readListingPage("https://www.yelp.com/bakery", lookup), "Bella Bakery Main St, 100");
    assert.equal((await readListingPage("https://www.yelp.com/long", lookup))?.length, 60_000);
    assert.deepEqual(new Set(dialled), new Set([PUBLIC_IP]));
  });

  it("reads nothing else: another site, plain http, a private address, a redirect, an error or a file", async (test) => {
    const { lookup, visited } = await start(test);
    for (const address of ["https://directory.example/", "http://www.yelp.com/bakery", "https://inside.yelp.com/", "https://yelp.com:8443/", "not a link"]) assert.equal(await readListingPage(address, lookup), null, address);
    assert.deepEqual(visited, []);
    for (const path of ["/moved", "/gone", "/photo"]) assert.equal(await readListingPage(`https://www.yelp.com${path}`, lookup), null, path);
    assert.deepEqual(visited, ["www.yelp.com/moved", "www.yelp.com/gone", "www.yelp.com/photo"]);
  });
});
