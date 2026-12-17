import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { translator } from "@/platform/i18n/translator";

import { activeDiscount, discountDate, discountEnd, discounted, type Discount } from "./discount";
import { discountSentence, gridLine, gridNote, regularTemplate, withRegular } from "./discount-texts";

const BEFORE = new Date("2026-12-16T12:00:00Z");
const ON = { CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: "2027-01-31" };
const HALF: Discount = { percent: 50, until: "2027-01-31" };

describe("credit discount", () => {
  it("is off when nothing is set", () => {
    assert.equal(activeDiscount(BEFORE, {}), null);
  });

  it("is off without an end date, so it can never run open-ended", () => {
    assert.equal(activeDiscount(BEFORE, { CREDIT_DISCOUNT_PERCENT: "50" }), null);
    assert.equal(activeDiscount(BEFORE, { CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: "" }), null);
  });

  it("is off for a date that is not a real day in YYYY-MM-DD", () => {
    for (const until of ["2027-02-30", "2027-13-01", "31/01/2027", "2027-1-31", "soon", "2027-01-31T00:00:00Z"]) {
      assert.equal(activeDiscount(BEFORE, { CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: until }), null, until);
    }
  });

  it("is off for a percent outside 1 to 90 or not a whole number", () => {
    for (const percent of ["", "0", "91", "100", "-5", "12.5", "half", "050"]) {
      assert.equal(activeDiscount(BEFORE, { CREDIT_DISCOUNT_PERCENT: percent, CREDIT_DISCOUNT_UNTIL: "2027-01-31" }), null, percent);
    }
    assert.deepEqual(activeDiscount(BEFORE, { CREDIT_DISCOUNT_PERCENT: "1", CREDIT_DISCOUNT_UNTIL: "2027-01-31" }), { percent: 1, until: "2027-01-31" });
    assert.deepEqual(activeDiscount(BEFORE, { CREDIT_DISCOUNT_PERCENT: "90", CREDIT_DISCOUNT_UNTIL: "2027-01-31" }), { percent: 90, until: "2027-01-31" });
  });

  it("runs until the last day has ended everywhere: the next day at 12:00 UTC", () => {
    assert.equal(discountEnd("2027-01-31")?.toISOString(), "2027-02-01T12:00:00.000Z");
    assert.deepEqual(activeDiscount(BEFORE, ON), HALF);
    assert.deepEqual(activeDiscount(new Date("2027-01-31T23:59:59Z"), ON), HALF);
    assert.deepEqual(activeDiscount(new Date("2027-02-01T11:59:59.999Z"), ON), HALF);
    assert.equal(activeDiscount(new Date("2027-02-01T12:00:00Z"), ON), null);
    assert.equal(activeDiscount(new Date("2027-03-01T00:00:00Z"), ON), null);
  });

  it("rounds up, keeps a paid price at 1 or more and leaves 0 at 0", () => {
    assert.equal(discounted(1, HALF), 1);
    assert.equal(discounted(2, HALF), 1);
    assert.equal(discounted(17, HALF), 9);
    assert.equal(discounted(25, HALF), 13);
    assert.equal(discounted(49, HALF), 25);
    assert.equal(discounted(0, HALF), 0);
    assert.equal(discounted(1, { percent: 90, until: "2027-01-31" }), 1);
    assert.equal(discounted(15, { percent: 90, until: "2027-01-31" }), 2);
    assert.equal(discounted(10, { percent: 30, until: "2027-01-31" }), 7);
    assert.equal(discounted(17, null), 17);
  });

  it("writes the end date the way each language does", () => {
    assert.equal(discountDate("2027-01-31", "en"), "January 31, 2027");
    assert.equal(discountDate("2027-01-31", "pt-BR"), "31 de janeiro de 2027");
    assert.equal(discountDate("2027-01-31", "es"), "31 de enero de 2027");
  });
});

describe("credit discount texts", () => {
  it("has the same keys in the three languages", () => {
    const keys = Object.keys(en.discount).sort();
    assert.deepEqual(keys, ["gridLine", "gridNote", "regular", "sentenceHalf", "sentencePercent"]);
    assert.deepEqual(Object.keys(ptBR.discount).sort(), keys);
    assert.deepEqual(Object.keys(es.discount).sort(), keys);
  });

  it("says half with the real date at 50 percent", () => {
    assert.equal(discountSentence(translator("en", "discount"), HALF, "en"), "Launch price: every read costs half the credits, rounded up, until January 31, 2027.");
    assert.equal(discountSentence(translator("pt-BR", "discount"), HALF, "pt-BR"), "Preço de lançamento: toda leitura custa metade dos créditos, arredondada para cima, até 31 de janeiro de 2027.");
    assert.equal(discountSentence(translator("es", "discount"), HALF, "es"), "Precio de lanzamiento: cada lectura cuesta la mitad de los créditos, redondeada hacia arriba, hasta el 31 de enero de 2027.");
  });

  it("says the percent when it is not 50", () => {
    const third: Discount = { percent: 30, until: "2027-01-31" };
    assert.equal(discountSentence(translator("en", "discount"), third, "en"), "Launch price: every read costs 30% fewer credits, rounded up, until January 31, 2027.");
    assert.match(discountSentence(translator("pt-BR", "discount"), third, "pt-BR"), /30% menos créditos.*31 de janeiro de 2027\.$/);
    assert.match(discountSentence(translator("es", "discount"), third, "es"), /30% menos créditos.*31 de enero de 2027\.$/);
    for (const locale of ["en", "pt-BR", "es"]) assert.doesNotMatch(discountSentence(translator(locale, "discount"), third, locale), /half|metade|mitad/);
  });

  it("puts the regular number beside a discounted one and nothing beside an equal one", () => {
    const t = translator("en", "discount");
    assert.equal(withRegular(t, "9 credits", 9, 17), "9 credits (regular 17)");
    assert.equal(withRegular(t, "1 credit", 1, 1), "1 credit");
    assert.equal(regularTemplate(t), "regular {n}");
    assert.equal(gridNote(t, 25, 49), "The launch price applies to the whole read: a 7×7 grid costs 25 credits (regular 49).");
    assert.equal(gridLine(translator("pt-BR", "discount"), 25, 49), "Grade 7×7, 25 créditos (normal 49)");
    assert.equal(gridLine(translator("es", "discount"), 25, 49), "Cuadrícula de 7×7, 25 créditos (normal 49)");
  });
});
