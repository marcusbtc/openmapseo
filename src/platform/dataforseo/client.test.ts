import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { businessInfoRequest, businessKeyword, callDataForSeo } from "./client";

const PASSWORD = "segredo-que-nao-pode-vazar";
const DIRECT = { via: "dataforseo", login: "login", password: PASSWORD } as const;

function fakeFetch(body: unknown, status = 200): typeof fetch {
  return (async (_url, init) => {
    const header = new Headers(init?.headers).get("authorization") ?? "";
    assert.match(header, /^Basic /);
    assert.equal(Buffer.from(header.slice(6), "base64").toString("utf8"), `login:${PASSWORD}`);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("DataForSEO client", () => {
  it("stores the cost the API returned, in micro-dollars", async () => {
    const request = businessInfoRequest("Pet Shop Exemplo", "Foz do Iguaçu");
    assert.equal(request.quotedCostMicroUsd, 5400);
    const r = await callDataForSeo(request, {
      fetch: fakeFetch({ cost: 0.0054, status_code: 20000, tasks: [{ id: "tarefa-1", result: [] }] }),
      access: DIRECT,
    });
    assert.equal(r.registro.costMicroUsd, 5400);
    assert.equal(r.registro.taskId, "tarefa-1");
    assert.equal(r.registro.ok, true);
    assert.equal(JSON.stringify(r.registro).includes(PASSWORD), false);
  });

  it("puts the city in the keyword and sends a location code, never a bare city as the location", () => {
    assert.deepEqual(businessInfoRequest("Pet Shop Exemplo", "Foz do Iguaçu").body, [{ keyword: "Pet Shop Exemplo Foz do Iguaçu", language_code: "pt", location_code: 2840 }]);
    assert.deepEqual(businessInfoRequest("Pet Shop Exemplo", null).body, [{ keyword: "Pet Shop Exemplo", language_code: "pt", location_code: 2840 }]);
    assert.equal(businessKeyword("Pet Shop de Foz do Iguaçu", "foz do iguaçu"), "Pet Shop de Foz do Iguaçu");
  });

  it("uses the quoted cost when the response has no cost", async () => {
    const request = businessInfoRequest("Pet Shop Exemplo", null);
    const r = await callDataForSeo(request, {
      fetch: fakeFetch({ status_code: 20000, tasks: [{ id: "t2" }] }),
      access: DIRECT,
    });
    assert.equal(r.registro.costMicroUsd, 5400);
  });

  it("does not charge the quoted price when the response fails without cost", async () => {
    const request = businessInfoRequest("Pet Shop Exemplo", null);
    const r = await callDataForSeo(request, {
      fetch: (async () => new Response("<html>502</html>", { status: 502 })) as typeof fetch,
      access: DIRECT,
    });
    assert.equal(r.registro.ok, false);
    assert.equal(r.registro.costMicroUsd, 0);
  });

  it("does not invent a cost when the network drops", async () => {
    const request = businessInfoRequest("Pet Shop Exemplo", null);
    const r = await callDataForSeo(request, {
      fetch: (async () => {
        throw new Error("rede fora");
      }) as typeof fetch,
      access: DIRECT,
    });
    assert.equal(r.registro.ok, false);
    assert.equal(r.registro.costMicroUsd, 0);
    assert.equal(r.registro.statusHttp, 0);
    assert.equal(JSON.stringify(r).includes(PASSWORD), false);
  });

  it("gives every request a deadline and reports a silent provider as a failed call", async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    const silent = (async (_url, init) => {
      signals.push(init?.signal);
      throw new DOMException("The operation timed out", "TimeoutError");
    }) as typeof fetch;
    const request = businessInfoRequest("Pet Shop Exemplo", null);
    const direct = await callDataForSeo(request, { fetch: silent, access: DIRECT });
    const monid = await callDataForSeo(request, { fetch: silent, access: { via: "monid", apiKey: "key" } });
    assert.deepEqual([direct.registro.ok, monid.registro.ok, direct.registro.costMicroUsd, monid.registro.costMicroUsd], [false, false, 0, 0]);
    assert.ok(signals.length === 2 && signals.every((signal) => signal instanceof AbortSignal));
  });
});
