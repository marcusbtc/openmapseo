import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { PENDING_INCREASES, CURRENT_PRICE, PRICE_ITEMS, listPrice, quote, regularPrice, unitsPerPrice } from "./prices";

describe("current prices", () => {
  it("charges the four items at today's amount, not the proposed amount", () => {
    for (const row of PENDING_INCREASES) {
      assert.equal(CURRENT_PRICE[row.item], row.current);
      assert.notEqual(CURRENT_PRICE[row.item], row.proposed);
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

  it("prices one AI post image at 19 credits, after the older items so they keep their order", () => {
    assert.equal(CURRENT_PRICE.postImage, 19);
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

  it("prices one alert email to one address at 1 credit", () => {
    assert.equal(CURRENT_PRICE.alertEmail, 1);
    assert.equal(quote("alertEmail", 3), 3);
  });

  it("prices one question search at 3 credits, listed last", () => {
    assert.equal(CURRENT_PRICE.questionSearch, 3);
    assert.equal(PRICE_ITEMS.at(-1), "questionSearch");
  });
});

describe("what a read is charged", () => {
  const BILLING = process.env.BILLING;

  afterEach(() => {
    if (BILLING === undefined) delete process.env.BILLING;
    else process.env.BILLING = BILLING;
  });

  it("is the price of the list, rounded up once for the whole read", () => {
    delete process.env.BILLING;
    for (const item of PRICE_ITEMS) {
      assert.equal(quote(item), CURRENT_PRICE[item], item);
      assert.equal(listPrice(item), quote(item), item);
      assert.equal(regularPrice(item), CURRENT_PRICE[item], item);
    }
    assert.equal(quote("gradePonto", 49), 17);
  });

  it("is 0 with billing off", () => {
    process.env.BILLING = "off";
    for (const item of PRICE_ITEMS) assert.equal(quote(item, 7), 0, item);
  });

  it("still rejects a bad quantity with billing off", () => {
    process.env.BILLING = "off";
    assert.throws(() => quote("saude", 0), TypeError);
  });
});
