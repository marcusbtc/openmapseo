import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { businessInfoRequest, businessKeyword, callDataForSeo, dataForSeoCredentials } from "./client";

const PASSWORD = "segredo-que-nao-pode-vazar";
const DIRECT = { login: "login", password: PASSWORD } as const;

function fakeFetch(body: unknown, status = 200): typeof fetch {
  return (async (_url, init) => {
    const header = new Headers(init?.headers).get("authorization") ?? "";
    assert.match(header, /^Basic /);
    assert.equal(Buffer.from(header.slice(6), "base64").toString("utf8"), `login:${PASSWORD}`);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("DataForSEO client", () => {
  it("needs both the login and the password", () => {
    const names = ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"] as const;
    const saved = names.map((name) => process.env[name]);
    const read = (login: string, password: string) => {
      process.env.DATAFORSEO_LOGIN = login;
      process.env.DATAFORSEO_PASSWORD = password;
      return dataForSeoCredentials();
    };
    try {
      assert.deepEqual(read(" login ", ` ${PASSWORD} `), { login: "login", password: PASSWORD });
      assert.equal(read("login", " "), null);
      assert.equal(read("", PASSWORD), null);
    } finally {
      names.forEach((name, i) => (saved[i] === undefined ? delete process.env[name] : (process.env[name] = saved[i])));
    }
  });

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
    assert.deepEqual([direct.registro.ok, direct.registro.costMicroUsd], [false, 0]);
    assert.ok(signals.length === 1 && signals[0] instanceof AbortSignal);
  });

  it("says how long the answer took, or how long it waited before the call failed", async () => {
    const slow = (answer: () => Response) => (async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return answer();
    }) as typeof fetch;
    const request = businessInfoRequest("Bakery", null);
    const answered = await callDataForSeo(request, { fetch: slow(() => Response.json({ status_code: 20000 })), access: DIRECT });
    const failed = await callDataForSeo(request, { fetch: slow(() => assert.fail("network")), access: DIRECT });
    for (const { registro } of [answered, failed]) assert.ok(registro.durationMs >= 55 && registro.durationMs < 5_000, String(registro.durationMs));
    assert.deepEqual([answered.registro.ok, failed.registro.ok], [true, false]);
  });
});
