import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { fakeInternet, PUBLIC_IP } from "@/platform/outside/test-support";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { guardedFetcher } = await import("./fetcher");

const START = "http://bella.example/";
const NAMES = { "bella.example": [PUBLIC_IP], "www.bella.example": ["192.88.99.1"], "elsewhere.example": [PUBLIC_IP] };
const REDIRECTS: Record<string, string> = {
  "/old": "/menu",
  "/away": "http://elsewhere.example/",
  "/number": "http://127.0.0.1/secret",
  "/www": "http://www.bella.example/",
};

describe("site crawl: every address on the way", () => {
  const start = (test: Parameters<typeof fakeInternet>[0]) =>
    fakeInternet(test, NAMES, (request, response) => {
      const to = REDIRECTS[request.url ?? ""];
      response.setHeader("Connection", "close");
      if (to) response.writeHead(301, { Location: to }).end();
      else response.writeHead(200, { "Content-Type": "text/html" }).end("<h1>Menu</h1>");
    });

  it("follows a redirect inside the site", async (test) => {
    const { lookup, dialled } = await start(test);
    const { ms, ...answer } = await guardedFetcher(START, lookup)("http://bella.example/old");
    assert.ok(ms >= 0);
    assert.deepEqual(answer, { url: "http://bella.example/menu", status: 200, contentType: "text/html", body: "<h1>Menu</h1>" });
    assert.deepEqual(dialled, [PUBLIC_IP, PUBLIC_IP]);
  });

  it("does not leave the site, by name or by number", async (test) => {
    const { lookup, visited } = await start(test);
    for (const path of ["/away", "/number"]) {
      const answer = await guardedFetcher(START, lookup)(`http://bella.example${path}`);
      assert.deepEqual([answer.url, answer.status, answer.body], [`http://bella.example${path}`, 301, ""]);
    }
    assert.deepEqual(visited, ["bella.example/away", "bella.example/number"]);
  });

  it("asks the DNS again at each hop and stops at a private answer", async (test) => {
    const { lookup, visited } = await start(test);
    await assert.rejects(guardedFetcher(START, lookup)("http://bella.example/www"), { code: "private" });
    let answers = 0;
    const changing = async (host: string) => ((answers += 1) === 1 ? lookup(host) : [{ address: "10.0.0.5", family: 4 }]);
    await assert.rejects(guardedFetcher(START, changing)("http://bella.example/old"), { code: "private" });
    assert.deepEqual(visited, ["bella.example/www", "bella.example/old"]);
  });
});
