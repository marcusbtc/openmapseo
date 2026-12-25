import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { addressLookup, forgetAddresses } from "./address";
import { nominatimTurn } from "./pace";

const noWait = async () => {};

function answering(body: unknown, status = 200) {
  const calls: Array<{ url: string; agent: string | null }> = [];
  const fake = (async (url: URL | string, init?: RequestInit) => {
    calls.push({ url: String(url), agent: new Headers(init?.headers).get("User-Agent") });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fake, calls };
}

describe("address position", () => {
  beforeEach(() => forgetAddresses());

  it("finds the position of an address and names who is asking", async () => {
    const { fake, calls } = answering([{ lat: "-23.5562001", lon: "-46.6600643" }]);
    const found = await addressLookup("  Rua Haddock Lobo, 354 -  Cerqueira César, São Paulo - SP ", { fetch: fake, contact: "https://example.com", turn: noWait });
    assert.deepEqual(found, { status: "found", center: { latitude: -23.5562001, longitude: -46.6600643 } });
    assert.equal(calls.length, 1);
    const url = new URL(calls[0]!.url);
    assert.equal(url.origin + url.pathname, "https://nominatim.openstreetmap.org/search");
    assert.equal(url.searchParams.get("q"), "Rua Haddock Lobo, 354 - Cerqueira César, São Paulo - SP");
    assert.equal(url.searchParams.get("limit"), "1");
    assert.equal(calls[0]!.agent, "OpenMapSEO (https://example.com)");
  });

  it("asks once per address, however it is typed, and remembers an empty answer too", async () => {
    const found = answering([{ lat: "-16.68", lon: "-49.27" }]);
    const deps = { fetch: found.fake, contact: "x", turn: noWait };
    const first = await addressLookup("Rua 3A 211, Goiânia, GO", deps);
    const second = await addressLookup("rua 3a 211,  goiânia, go", deps);
    assert.deepEqual(first, { status: "found", center: { latitude: -16.68, longitude: -49.27 } });
    assert.deepEqual(second, first);
    assert.equal(found.calls.length, 1);

    const empty = answering([]);
    const emptyDeps = { fetch: empty.fake, contact: "x", turn: noWait };
    assert.deepEqual(await addressLookup("Nowhere Street 1", emptyDeps), { status: "empty" });
    assert.deepEqual(await addressLookup("Nowhere Street 1", emptyDeps), { status: "empty" });
    assert.equal(empty.calls.length, 1);
  });

  it("asks a second time when the first answer fails", async () => {
    let calls = 0;
    const flaky = (async () => {
      calls += 1;
      return calls === 1 ? new Response("busy", { status: 503 }) : new Response(JSON.stringify([{ lat: "-3.1", lon: "-60.0" }]), { status: 200 });
    }) as unknown as typeof fetch;
    assert.deepEqual(await addressLookup("Av. Eduardo Ribeiro 100, Manaus", { fetch: flaky, contact: "x", turn: noWait }), { status: "found", center: { latitude: -3.1, longitude: -60 } });
    assert.equal(calls, 2);
  });

  it("never throws: two failures say failed, and the next time asks again", async () => {
    const failing = answering([], 503);
    assert.deepEqual(await addressLookup("Rua da Aurora 10, Recife", { fetch: failing.fake, contact: "x", turn: noWait }), { status: "failed" });
    assert.equal(failing.calls.length, 2);
    const broken = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    assert.deepEqual(await addressLookup("Rua do Sol 5, Olinda", { fetch: broken, contact: "x", turn: noWait }), { status: "failed" });
    const working = answering([{ lat: "-8.05", lon: "-34.9" }]);
    assert.deepEqual(await addressLookup("Rua da Aurora 10, Recife", { fetch: working.fake, contact: "x", turn: noWait }), { status: "found", center: { latitude: -8.05, longitude: -34.9 } });
  });

  it("does not ask for an empty address", async () => {
    const { fake, calls } = answering([]);
    assert.deepEqual(await addressLookup("   ", { fetch: fake, contact: "x", turn: noWait }), { status: "empty" });
    assert.equal(calls.length, 0);
  });

  it("waits for its turn before every request", async () => {
    const order: string[] = [];
    const fake = (async () => {
      order.push("fetch");
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;
    const turn = async () => {
      order.push("turn");
    };
    await Promise.all([addressLookup("Street A 1", { fetch: fake, contact: "x", turn }), addressLookup("Street B 2", { fetch: fake, contact: "x", turn })]);
    assert.deepEqual(order.filter((step) => step === "turn").length, 2);
    assert.equal(order[0], "turn");
  });
});

describe("request pace", () => {
  it("starts requests one at a time, never closer than the gap", async () => {
    const starts: number[] = [];
    await Promise.all(
      [0, 1, 2].map(async () => {
        await nominatimTurn(120);
        starts.push(Date.now());
      }),
    );
    assert.equal(starts.length, 3);
    assert.ok(starts[1]! - starts[0]! >= 110, `gap ${starts[1]! - starts[0]!}`);
    assert.ok(starts[2]! - starts[1]! >= 110, `gap ${starts[2]! - starts[1]!}`);
  });
});
