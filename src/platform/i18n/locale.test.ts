import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { DEFAULT_LOCALE, LOCALES, cookieLanguage, htmlLanguage, parseLocale } from "./locale";
import { mergeMessages } from "./messages";

function paths(messages: object, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === "object" && value !== null ? paths(value, path) : [path];
  });
}

describe("language", () => {
  it("accepts the three languages and falls back to English for the rest", () => {
    assert.equal(DEFAULT_LOCALE, "en");
    assert.deepEqual(LOCALES, ["en", "pt-BR", "es"]);
    assert.equal(parseLocale("en"), "en");
    assert.equal(parseLocale("es"), "es");
    assert.equal(parseLocale("pt-BR"), "pt-BR");
    assert.equal(parseLocale(undefined), "en");
    assert.equal(parseLocale("fr"), "en");
    assert.equal(parseLocale("pt"), "en");
    assert.equal(htmlLanguage("pt-BR"), "pt");
    assert.equal(htmlLanguage("en"), "en");
    assert.equal(htmlLanguage("es"), "es");
  });

  it("reads the page language from the saved cookie when a visitor leaves the public site", () => {
    assert.equal(cookieLanguage("openmapseo-locale=pt-BR"), "pt");
    assert.equal(cookieLanguage("app_sessao=abc; openmapseo-locale=es; other=1"), "es");
    assert.equal(cookieLanguage("openmapseo-locale=en"), "en");
    assert.equal(cookieLanguage("openmapseo-locale=fr"), "en");
    assert.equal(cookieLanguage("not-openmapseo-locale=es"), "en");
    assert.equal(cookieLanguage(""), "en");
  });

  it("fills a missing key with English", () => {
    const output = mergeMessages(
      { a: "english", b: { c: "english-c", d: "english-d" } },
      { b: { c: "traduzido" } },
    );
    assert.deepEqual(output, { a: "english", b: { c: "traduzido", d: "english-d" } });
  });

  it("has the same keys in the three catalogs", () => {
    const base = paths(en).sort();
    assert.deepEqual(paths(ptBR).sort(), base);
    assert.deepEqual(paths(es).sort(), base);
  });

  it("translates the demo opening text", () => {
    assert.notEqual(en.demo.lede, ptBR.demo.lede);
    assert.notEqual(es.demo.lede, ptBR.demo.lede);
    assert.notEqual(es.demo.lede, en.demo.lede);
  });

  it("translates the demo sample in each language", () => {
    assert.equal(en.screens.grid.title, "french bread");
    assert.equal(ptBR.screens.grid.title, "pão francês");
    assert.equal(es.screens.grid.title, "pan francés");
    assert.equal(en.screens.health.title, en.screens.health.section);
    assert.equal(ptBR.screens.health.title, ptBR.screens.health.section);
    assert.equal(es.screens.health.title, es.screens.health.section);
    assert.notEqual(en.screens.keywords.rows.paoFrances.title, ptBR.screens.keywords.rows.paoFrances.title);
    assert.equal(es.screens.keywords.rows.perto.title, "pan cerca de mí");
  });
});
