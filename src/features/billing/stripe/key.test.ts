import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { classifyStripeKey, stripeMode } from "./key";

describe("Stripe key", () => {
  it("skips when the variable is empty", () => {
    assert.deepEqual(classifyStripeKey(undefined, "teste"), { tipo: "ausente" });
    assert.deepEqual(classifyStripeKey("  ", "live"), { tipo: "ausente" });
  });

  it("in test mode rejects live keys and any key without a test prefix", () => {
    assert.deepEqual(classifyStripeKey("sk_live_abc", "teste"), { tipo: "recusada", motivo: "live" });
    assert.deepEqual(classifyStripeKey("rk_live_abc", "teste"), { tipo: "recusada", motivo: "live" });
    assert.deepEqual(classifyStripeKey("pk_test_abc", "teste"), { tipo: "recusada", motivo: "formato" });
    assert.deepEqual(classifyStripeKey("rk_test_", "teste"), { tipo: "recusada", motivo: "formato" });
    assert.deepEqual(classifyStripeKey("sk_test_", "teste"), { tipo: "recusada", motivo: "formato" });
  });

  it("in test mode accepts sk_test_ and rk_test_ with a secret after the prefix", () => {
    assert.deepEqual(classifyStripeKey("rk_test_abc", "teste"), { tipo: "pronta", modo: "teste", chave: "rk_test_abc" });
    assert.deepEqual(classifyStripeKey("  sk_test_abc  ", "teste"), { tipo: "pronta", modo: "teste", chave: "sk_test_abc" });
  });

  it("in live mode accepts sk_live_ and rejects sk_test_", () => {
    assert.deepEqual(classifyStripeKey("sk_live_abc", "live"), { tipo: "pronta", modo: "live", chave: "sk_live_abc" });
    assert.deepEqual(classifyStripeKey("sk_test_abc", "live"), { tipo: "recusada", motivo: "teste" });
    assert.deepEqual(classifyStripeKey("sk_live_", "live"), { tipo: "recusada", motivo: "formato" });
    assert.deepEqual(classifyStripeKey("rk_live_abc", "live"), { tipo: "pronta", modo: "live", chave: "rk_live_abc" });
    assert.deepEqual(classifyStripeKey("rk_test_abc", "live"), { tipo: "recusada", motivo: "teste" });
  });

  it("STRIPE_MODE only becomes live with the word live; anything else is test", () => {
    assert.equal(stripeMode(undefined), "teste");
    assert.equal(stripeMode(""), "teste");
    assert.equal(stripeMode(" LIVE "), "live");
    assert.equal(stripeMode("production"), "teste");
    assert.equal(stripeMode("1"), "teste");
  });

  it("without a given mode, follows STRIPE_MODE from the environment", () => {
    const before = process.env.STRIPE_MODE;
    try {
      delete process.env.STRIPE_MODE;
      assert.deepEqual(classifyStripeKey("sk_live_abc"), { tipo: "recusada", motivo: "live" });
      process.env.STRIPE_MODE = "live";
      assert.equal(classifyStripeKey("sk_live_abc").tipo, "pronta");
    } finally {
      if (before === undefined) delete process.env.STRIPE_MODE;
      else process.env.STRIPE_MODE = before;
    }
  });
});
