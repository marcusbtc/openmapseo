import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";

import { leadDefaults } from "@/features/leads/defaults";

import { businessLanguage, knownBusinessCountry } from "./region";

const GOIANIA = { city: "Goiânia", phone: "+55 62 3224-5276", address: "R. 3A, 211 - St. Aeroporto, Goiânia - GO, 74075-090, Brasil" };

describe("business region", () => {
  it("reads the country from the phone or the address, and says when it does not know", () => {
    assert.equal(knownBusinessCountry(GOIANIA), "BR");
    assert.equal(knownBusinessCountry({ phone: null, address: "Av. Mariscal López 1234, Asunción, Paraguay" }), "PY");
    assert.equal(knownBusinessCountry({ phone: "+1 512 555 0100", address: null }), "US");
    assert.equal(knownBusinessCountry({ phone: null, address: null }), null);
  });

  it("writes in the business language: Portuguese for a Brazilian business, whatever the screen language", () => {
    assert.equal(businessLanguage(GOIANIA, "en"), "pt-BR");
    assert.equal(businessLanguage({ phone: "+595 21 000 000", address: null }, "en"), "es");
    assert.equal(businessLanguage({ phone: "+1 512 555 0100", address: null }, "pt-BR"), "en");
    assert.equal(businessLanguage(null, "es"), "es");
    assert.equal(businessLanguage({ phone: null, address: null }, "pt-BR"), "pt-BR");
  });
});

describe("lead search defaults", () => {
  it("starts on the active business country and city", () => {
    assert.deepEqual(leadDefaults(GOIANIA, "en"), { country: "BR", city: "Goiânia" });
    assert.deepEqual(leadDefaults({ city: "Asunción", phone: null, address: "Asunción, Paraguay" }, "pt-BR"), { country: "PY", city: "Asunción" });
  });

  it("falls back to the screen language when the business is unknown or outside the lead countries", () => {
    assert.deepEqual(leadDefaults(null, "en"), { country: "US", city: "" });
    assert.deepEqual(leadDefaults(null, "es"), { country: "PY", city: "" });
    assert.deepEqual(leadDefaults({ city: "Bogotá", phone: "+57 1 000 0000", address: null }, "pt-BR"), { country: "BR", city: "Bogotá" });
  });

  it("counts one review in the singular", () => {
    for (const [locale, one, many] of [["en", "(1 review)", "(66 reviews)"], ["pt-BR", "(1 avaliação)", "(66 avaliações)"], ["es", "(1 reseña)", "(66 reseñas)"]] as const) {
      const messages = JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as Messages;
      const t = createTranslator({ locale, messages, namespace: "app.leads" as never }) as unknown as (key: string, values: Record<string, number>) => string;
      assert.equal(t("reviews", { n: 1 }), one);
      assert.equal(t("reviews", { n: 66 }), many);
    }
  });
});
