import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { failure } from "./failures";

describe("account API failures", () => {
  it("turns a short balance into 402 with the numbers", () => {
    const error = failure({ ok: false, codigo: "saldo", saldo: 3, pedido: 49 });
    assert.equal(error.status, 402);
    assert.equal(error.code, "insufficient_credits");
    assert.match(error.message, /Balance: 3\. Needed: 49\./);
  });

  it("maps missing things to 404 and provider trouble to 502 or 503", () => {
    assert.equal(failure({ ok: false, codigo: "sem_perfil" }).status, 404);
    assert.equal(failure({ ok: false, codigo: "api" }).status, 502);
    assert.equal(failure({ ok: false, codigo: "sem_acesso" }).code, "not_configured");
    assert.equal(failure({ ok: false, codigo: "sem_cobranca" }).code, "billing_off");
  });

  it("never leaks an unknown internal code", () => {
    const error = failure({ ok: false, codigo: "algo_interno" });
    assert.equal(error.code, "failed");
    assert.equal(error.status, 422);
    assert.doesNotMatch(error.message, /algo_interno/);
  });
});
