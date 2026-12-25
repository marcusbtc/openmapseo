import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { fakeInternet, PUBLIC_IP } from "@/platform/outside/test-support";

import { allowedUrl } from "./network";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { fetchPage } = await import("./fetch-page");

const NAMES = {
  "clinic.example": [PUBLIC_IP],
  "www.clinic.example": ["2606:2800:220:1::1"],
  "inside.example": ["10.0.0.5"],
  "nat64.example": ["64:ff9b::7f00:1"],
  "mixed.example": [PUBLIC_IP, "127.0.0.1"],
};

const REDIRECTS: Record<string, string> = {
  "/old": "http://www.clinic.example/new",
  "/number": "http://169.254.169.254/latest",
  "/nat64-number": "http://[64:ff9b::7f00:1]/",
  "/name": "http://inside.example/",
  "/nat64-name": "http://nat64.example/",
  "/mixed": "http://mixed.example/",
  "/loop": "/loop",
};

describe("site audit: every address on the way", () => {
  const start = async (test: Parameters<typeof fakeInternet>[0]) => {
    const internet = await fakeInternet(test, NAMES, (request, response) => {
      const to = REDIRECTS[request.url ?? ""];
      if (to) response.writeHead(302, { Location: to }).end();
      else response.writeHead(200, { "Content-Type": "text/html" }).end("<title>New site</title>");
    });
    return { ...internet, network: { allow: allowedUrl, lookup: internet.lookup } };
  };

  it("follows a redirect to another public host and connects only to checked addresses", async (test) => {
    const { network, dialled, visited } = await start(test);
    const page = await fetchPage("http://clinic.example/old", { network });
    assert.deepEqual([page.url, page.status, page.html], ["http://www.clinic.example/new", 200, "<title>New site</title>"]);
    assert.deepEqual(page.chain, ["http://clinic.example/old", "http://www.clinic.example/new"]);
    assert.deepEqual(dialled, [PUBLIC_IP, "2606:2800:220:1::1"]);
    assert.deepEqual(visited, ["clinic.example/old", "www.clinic.example/new"]);
  });

  it("stops before it connects when a redirect leads to a private address", async (test) => {
    const { network, visited } = await start(test);
    const paths = ["/number", "/nat64-number", "/name", "/nat64-name", "/mixed"];
    for (const path of paths) await assert.rejects(fetchPage(`http://clinic.example${path}`, { network }), { reason: "bloqueado" }, path);
    assert.deepEqual(visited, paths.map((path) => `clinic.example${path}`));
  });

  it("stops when the site itself resolves to a private address, or redirects without end", async (test) => {
    const { network, visited } = await start(test);
    for (const host of ["inside.example", "nat64.example", "mixed.example"]) await assert.rejects(fetchPage(`http://${host}/`, { network }), { reason: "bloqueado" }, host);
    await assert.rejects(fetchPage("http://nowhere.example/", { network }), { reason: "rede" });
    assert.deepEqual(visited, []);
    await assert.rejects(fetchPage("http://clinic.example/loop", { network }), { reason: "rede" });
    assert.equal(visited.length, 6);
  });
});
