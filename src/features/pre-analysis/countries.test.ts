import assert from "node:assert/strict";
import test from "node:test";

import { COUNTRIES } from "@/features/leads/maps";

import { countryLanguage, countryLocation, countryOptions, matchCountries, SEARCH_COUNTRIES } from "./countries";
import { searchPlace } from "./search-place";

const ids = (text: string, locale = "pt-BR") => matchCountries(countryOptions(locale), text).map((country) => country.id);

test("offers every country, named and sorted in the language of the screen", () => {
  assert.equal(SEARCH_COUNTRIES.length, 250);
  for (const locale of ["en", "pt-BR", "es"]) {
    const options = countryOptions(locale);
    assert.equal(options.length, 250);
    assert.deepEqual(options.filter((country) => country.name === country.id), []);
    assert.deepEqual(options.map((country) => country.name), options.map((country) => country.name).sort((a, b) => a.localeCompare(b, locale)));
  }
  assert.equal(countryOptions("pt-BR").find((country) => country.id === "DE")?.name, "Alemanha");
  assert.equal(countryOptions("es").find((country) => country.id === "DE")?.name, "Alemania");
});

test("finds a country by part of its name, without accents, or by its short name", () => {
  assert.deepEqual(ids("japao"), ["JP"]);
  assert.equal(ids("eua")[0], "US");
  assert.equal(ids("ee.uu", "es")[0], "US");
  assert.equal(ids("uk", "en")[0], "GB");
  assert.equal(ids("bra")[0], "BR");
  assert.equal(ids("unidos").includes("AE"), true);
  assert.deepEqual(ids("zzzz"), []);
  assert.equal(ids("  ").length, 250);
});

test("keeps the location and language that lead search already uses", () => {
  for (const country of COUNTRIES) {
    assert.equal(countryLocation(country.id), country.local, country.id);
    assert.equal(countryLanguage(country.id), country.language, country.id);
  }
  assert.equal(countryLocation("ZZ"), null);
  assert.equal(countryLocation("toString"), null);
});

test("starts on the country of the business in use, even outside the lead search list", () => {
  assert.deepEqual(searchPlace({ city: "Bogotá", phone: "+57 1 000 0000", address: null }, "pt-BR"), { country: "CO", city: "Bogotá" });
  assert.deepEqual(searchPlace(null, "es"), { country: "PY", city: "" });
});
