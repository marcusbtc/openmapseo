import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { APPROVED_PACKS } from "@/features/gbp/prices";

import { checkoutSessionRequest, lookupPrice } from "./checkout";

describe("checkout session", () => {
  it("uses the id returned by the lookup key and does not store an id in the request", () => {
    const pack = APPROVED_PACKS[0];
    const priceId = lookupPrice(
      [
        { id: "price_outro", lookup_key: "opengbp_credits_1250", active: true, unit_amount: 2000 },
        { id: "price_resolvido", lookup_key: "opengbp_credits_350", active: true, unit_amount: 700 },
        { id: "price_inativo", lookup_key: "opengbp_credits_350", active: false, unit_amount: 700 },
      ],
      pack.id,
      pack.usdCents,
    );
    assert.equal(priceId, "price_resolvido");
    const request = checkoutSessionRequest({
      pacote: pack,
      priceId: priceId ?? "",
      accountId: "conta-1",
      successUrl: "http://localhost:3000/pricing?pago=1",
      cancelUrl: "http://localhost:3000/pricing?cancelado=1",
      sufixo: "abcdefgh",
    });
    assert.equal(request.mode, "payment");
    assert.deepEqual(request.line_items[0], { price: "price_resolvido", quantity: 1 });
    assert.equal(request.line_items[0].quantity, 1);
    assert.equal(request.metadata.lookupKey, "opengbp_credits_350");
    assert.equal(request.metadata.accountId, "conta-1");
    assert.deepEqual(request.metadata, { accountId: "conta-1", lookupKey: "opengbp_credits_350" });
    const withLanguage = checkoutSessionRequest({ pacote: pack, priceId: priceId ?? "", accountId: "conta-1", successUrl: "http://localhost:3000/a", cancelUrl: "http://localhost:3000/b", sufixo: "abcdefgh", locale: "es" });
    assert.deepEqual(withLanguage.metadata, { accountId: "conta-1", lookupKey: "opengbp_credits_350", locale: "es" });
    assert.equal(request.integration_identifier, "opengbp_precos_abcdefgh");
    assert.deepEqual(request.adaptive_pricing, { enabled: false });
    assert.equal("customer_email" in request, false);
    assert.equal("locale" in request, false);
    assert.equal(withLanguage.locale, "es");
    const forBuyer = checkoutSessionRequest({ pacote: pack, priceId: priceId ?? "", accountId: "conta-1", successUrl: "http://localhost:3000/a", cancelUrl: "http://localhost:3000/b", sufixo: "abcdefgh", locale: "pt-BR", email: "ada@example.com" });
    assert.equal(forBuyer.customer_email, "ada@example.com");
    assert.equal(forBuyer.locale, "pt-BR");
    assert.equal(checkoutSessionRequest({ pacote: pack, priceId: priceId ?? "", accountId: "conta-1", successUrl: "http://localhost:3000/a", cancelUrl: "http://localhost:3000/b", sufixo: "abcdefgh", locale: "fr" }).locale, undefined);
    const json = JSON.stringify(request);
    assert.equal(json.includes("price_data"), false);
    assert.equal(json.includes("payment_method_types"), false);
    assert.equal(json.includes("automatic_tax"), false);
    assert.equal(json.includes("tax_behavior"), false);
    assert.equal(json.includes("sk_"), false);
  });
});
