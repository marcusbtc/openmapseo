import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { fakeInternet, PUBLIC_IP } from "@/platform/outside/test-support";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { pinnedSender } = await import("./transport");

const NAMES = { "hooks.example.com": [PUBLIC_IP], "nat64.example.com": ["64:ff9b::a00:1"] };
const message = (url: string) => ({ url, body: "{}", headers: { "Content-Type": "application/json" } });

describe("webhook delivery", () => {
  const start = async (test: Parameters<typeof fakeInternet>[0]) => {
    const internet = await fakeInternet(test, NAMES, (request, response) => {
      if (request.url === "/moved") response.writeHead(307, { Location: "http://127.0.0.1/secret" }).end();
      else response.writeHead(request.method === "POST" ? 204 : 405).end();
    });
    return { ...internet, send: pinnedSender(internet.lookup, () => false) };
  };

  it("posts to the address that was checked", async (test) => {
    const { send, dialled, visited } = await start(test);
    assert.deepEqual(await send(message("http://hooks.example.com/in")), { status: 204, error: null, permanent: false });
    assert.deepEqual([dialled, visited], [[PUBLIC_IP], ["hooks.example.com/in"]]);
  });

  it("does not follow a redirect", async (test) => {
    const { send, visited } = await start(test);
    assert.deepEqual(await send(message("http://hooks.example.com/moved")), { status: 307, error: "http 307", permanent: false });
    assert.deepEqual(visited, ["hooks.example.com/moved"]);
  });

  it("answers with the status when the receiver cuts its answer or never ends it", { timeout: 5_000 }, async (test) => {
    const { lookup } = await fakeInternet(test, NAMES, (request, response) => {
      response.writeHead(200, { "Content-Length": "100" });
      response.write("a", () => request.url === "/cut" && response.destroy());
    });
    const send = pinnedSender(lookup, () => false, 200);
    for (const url of ["/cut", "/endless"]) assert.deepEqual(await send(message(`http://hooks.example.com${url}`)), { status: 200, error: null, permanent: false });
  });

  it("gives up on a receiver that sends its headers one byte at a time", { timeout: 5_000 }, async (test) => {
    const { lookup } = await fakeInternet(test, NAMES, (_request, response) => {
      response.socket?.write("HTTP/1.1 200 OK\r\nX-Slow: ");
      const drip = setInterval(() => response.socket?.write("a"), 20);
      response.socket?.on("close", () => clearInterval(drip));
    });
    assert.deepEqual(await pinnedSender(lookup, () => false, 200)(message("http://hooks.example.com/in")), { status: null, error: "timeout", permanent: false });
  });

  it("gives up on a private address and tries again after a DNS failure", async (test) => {
    const { send, visited } = await start(test);
    assert.deepEqual(await send(message("http://nat64.example.com/in")), { status: null, error: "private", permanent: true });
    assert.deepEqual(await send(message("http://[64:ff9b::a00:1]/in")), { status: null, error: "private", permanent: true });
    assert.deepEqual(await send(message("http://nowhere.example.com/in")), { status: null, error: "dns", permanent: false });
    assert.deepEqual(visited, []);
  });
});
