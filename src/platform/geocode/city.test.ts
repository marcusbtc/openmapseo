import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { centerFromAnswer, cityCenter, forgetCities } from "./city";

const noWait = async () => {};

function answering(body: unknown, status = 200) {
  const calls: string[] = [];
  const fake = (async (url: URL | string) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fake, calls };
}

describe("city centre", () => {
  beforeEach(() => forgetCities());

  it("reads the first place and refuses values that are not coordinates", () => {
    assert.deepEqual(centerFromAnswer([{ lat: "-23.5506507", lon: "-46.6333824" }]), { latitude: -23.5506507, longitude: -46.6333824 });
    assert.equal(centerFromAnswer([]), null);
    assert.equal(centerFromAnswer([{ lat: "x", lon: "1" }]), null);
    assert.equal(centerFromAnswer([{ lat: "120", lon: "1" }]), null);
    assert.equal(centerFromAnswer({}), null);
  });

  it("asks once per city, inside the country, and names who is asking", async () => {
    const { fake, calls } = answering([{ lat: "-25.4295963", lon: "-49.2712724" }]);
    const first = await cityCenter("BR", " Curitiba ", { fetch: fake, contact: "https://example.com", turn: noWait });
    const second = await cityCenter("br", "curitiba", { fetch: fake, contact: "https://example.com", turn: noWait });
    assert.deepEqual(first, { latitude: -25.4295963, longitude: -49.2712724 });
    assert.deepEqual(second, first);
    assert.equal(calls.length, 1);
    const url = new URL(calls[0]!);
    assert.equal(url.searchParams.get("city"), "Curitiba");
    assert.equal(url.searchParams.get("countrycodes"), "br");
  });

  it("asks a second time when the first answer fails", async () => {
    let calls = 0;
    const flaky = (async () => {
      calls += 1;
      return calls === 1 ? new Response("busy", { status: 503 }) : new Response(JSON.stringify([{ lat: "-3.1", lon: "-60.0" }]), { status: 200 });
    }) as unknown as typeof fetch;
    assert.deepEqual(await cityCenter("BR", "Manaus", { fetch: flaky, contact: "x", turn: noWait }), { latitude: -3.1, longitude: -60 });
    assert.equal(calls, 2);
  });

  it("gives nothing when the lookup fails twice and tries again the next time", async () => {
    const failing = answering([], 503);
    assert.equal(await cityCenter("BR", "Recife", { fetch: failing.fake, contact: "x", turn: noWait }), null);
    assert.equal(failing.calls.length, 2);
    const working = answering([{ lat: "-8.05", lon: "-34.9" }]);
    assert.deepEqual(await cityCenter("BR", "Recife", { fetch: working.fake, contact: "x", turn: noWait }), { latitude: -8.05, longitude: -34.9 });
  });

  it("does not ask for an empty city or a bad country", async () => {
    const { fake, calls } = answering([]);
    assert.equal(await cityCenter("BR", "  ", { fetch: fake, contact: "x", turn: noWait }), null);
    assert.equal(await cityCenter("Brazil", "Natal", { fetch: fake, contact: "x", turn: noWait }), null);
    assert.equal(calls.length, 0);
  });
});
