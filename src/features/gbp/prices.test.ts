import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PENDING_INCREASES, CURRENT_PRICE, PENDING_CLOUD_PROPOSAL, PRICE_ITEMS, listPrice, quote, regularPrice, packById, unitsPerPrice } from "./prices";

describe("current prices", () => {
  it("charges the four items at today's amount, not the proposed amount", () => {
    for (const row of PENDING_INCREASES) {
      assert.equal(CURRENT_PRICE[row.item], row.atual);
      assert.notEqual(CURRENT_PRICE[row.item], row.proposto);
    }
  });

  it("does not deduct credit when connecting the profile", () => {
    assert.equal(quote("conectar"), 0);
  });

  it("prices the standard grid point at 1 credit for every 3, rounded up, and the other levels per point", () => {
    assert.equal(unitsPerPrice("gradePonto"), 3);
    assert.equal(unitsPerPrice("gradePontoPremium"), 1);
    assert.equal(unitsPerPrice("saude"), 1);
    assert.deepEqual([9, 25, 49, 81, 225].map((points) => quote("gradePonto", points)), [3, 9, 17, 27, 75]);
    assert.equal(quote("gradePontoPremium", 225), 450);
    assert.equal(quote("gradePontoUltra", 225), 900);
    assert.equal(listPrice("gradePonto", 49), quote("gradePonto", 49));
  });

  it("charges only the four approved packs (the Stripe mode comes from STRIPE_MODE)", () => {
    assert.deepEqual(
      ["opengbp_credits_350", "opengbp_credits_1250", "opengbp_credits_4000", "opengbp_credits_10000"].map((id) => {
        const pack = packById(id);
        return pack && { id: pack.id, usdCents: pack.usdCents, creditos: pack.credits };
      }),
      [
        { id: "opengbp_credits_350", usdCents: 700, creditos: 350 },
        { id: "opengbp_credits_1250", usdCents: 2000, creditos: 1250 },
        { id: "opengbp_credits_4000", usdCents: 5000, creditos: 4000 },
        { id: "opengbp_credits_10000", usdCents: 10000, creditos: 10000 },
      ],
    );
    assert.equal(packById("avulso-7"), null);
    assert.equal(packById("cloud-9"), null);
    assert.equal(PENDING_CLOUD_PROPOSAL.cobra, false);
    assert.equal(PENDING_CLOUD_PROPOSAL.monthlyCents, 900);
    assert.equal(PENDING_CLOUD_PROPOSAL.extraLocationCents, 300);
    assert.equal(PENDING_CLOUD_PROPOSAL.agencyMonthlyCents, 4900);
  });

  it("keeps the prices in force for pre-analysis, categories, reviews and the fallback", () => {
    assert.equal(CURRENT_PRICE.preAnaliseRapida, 2);
    assert.equal(CURRENT_PRICE.preAnaliseCompleta, 5);
    assert.equal(CURRENT_PRICE.categoriasPalavra, 5);
    assert.equal(CURRENT_PRICE.avaliacoesPor100, 2);
    assert.equal(CURRENT_PRICE.categoriasGradeReserva, 3);
  });

  it("prices the business search that finds a business by name and city at 1 credit", () => {
    assert.equal(CURRENT_PRICE.businessSearch, 1);
  });

  it("prices one AI post image at 11 credits, after the older items so they keep their order", () => {
    assert.equal(CURRENT_PRICE.postImage, 11);
    assert.equal(PRICE_ITEMS.indexOf("postImage"), 34);
    assert.equal(unitsPerPrice("postImage"), 1);
  });

  it("prices more related keywords at 150 credits, about twice a keyword search and more than its three provider reads", () => {
    assert.equal(CURRENT_PRICE.moreKeywords, 150);
    assert.ok(CURRENT_PRICE.moreKeywords > 2 * CURRENT_PRICE.palavrasLocal);
    assert.ok(CURRENT_PRICE.moreKeywords > 3 * CURRENT_PRICE.palavrasVolume);
    assert.ok(PRICE_ITEMS.indexOf("moreKeywords") > PRICE_ITEMS.indexOf("aiAnswerPerplexity"));
  });

  it("prices a Claude answer at 8 credits and a Perplexity answer at 3, listed after every older item", () => {
    assert.equal(CURRENT_PRICE.aiAnswerClaude, 8);
    assert.equal(CURRENT_PRICE.aiAnswerPerplexity, 3);
    assert.deepEqual(PRICE_ITEMS.slice(35, 37), ["aiAnswerClaude", "aiAnswerPerplexity"]);
  });

  it("prices one alert email to one address at 1 credit, listed last", () => {
    assert.equal(CURRENT_PRICE.alertEmail, 1);
    assert.equal(PRICE_ITEMS.at(-1), "alertEmail");
    assert.equal(quote("alertEmail", 3), 3);
  });
});

function withEnv<T>(values: Record<string, string | undefined>, run: () => T): T {
  const before = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
  try {
    for (const [name, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    return run();
  } finally {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

describe("prices with a discount", () => {
  const on = { CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: "2999-12-31", BILLING: undefined };
  const past = { CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: "2020-01-01", BILLING: undefined };

  it("charges the regular price when no discount is set or the date has passed", () => {
    for (const env of [{ CREDIT_DISCOUNT_PERCENT: undefined, CREDIT_DISCOUNT_UNTIL: undefined, BILLING: undefined }, past, { ...on, CREDIT_DISCOUNT_UNTIL: undefined }]) {
      withEnv(env, () => {
        for (const item of PRICE_ITEMS) assert.equal(quote(item), CURRENT_PRICE[item], item);
        assert.equal(quote("gradePonto", 49), 17);
      });
    }
  });

  it("discounts the total of a read after the quantity, not each unit", () => {
    withEnv(on, () => {
      assert.equal(quote("gradePonto", 49), 9);
      assert.equal(quote("gradePonto", 1), 1);
      assert.equal(quote("posicaoOrganica", 3), 5);
      assert.equal(quote("leads"), 13);
      assert.equal(quote("concorrentes"), 8);
      assert.equal(quote("saude"), 2);
      assert.equal(quote("rascunhoIaNossa"), 1);
      assert.equal(quote("conectar"), 0);
      assert.equal(quote("cardProprio"), 0);
    });
  });

  it("shows the same number it charges, and keeps the regular one beside it", () => {
    withEnv(on, () => {
      for (const item of PRICE_ITEMS) {
        assert.equal(listPrice(item), quote(item), item);
        assert.equal(regularPrice(item), CURRENT_PRICE[item], item);
        assert.ok(listPrice(item) <= regularPrice(item), item);
      }
      assert.equal(regularPrice("gradePonto", 49), 17);
    });
  });

  it("follows the clock it is given", () => {
    withEnv({ ...on, CREDIT_DISCOUNT_UNTIL: "2027-01-31" }, () => {
      assert.equal(listPrice("gradePonto", 49, new Date("2027-02-01T11:59:00Z")), 9);
      assert.equal(listPrice("gradePonto", 49, new Date("2027-02-01T12:00:00Z")), 17);
    });
  });

  it("stays at 0 with billing off", () => {
    withEnv({ ...on, BILLING: "off" }, () => {
      for (const item of PRICE_ITEMS) assert.equal(quote(item, 7), 0, item);
    });
  });
});
