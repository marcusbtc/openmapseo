import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../../messages/en.json";
import es from "../../../../messages/es.json";
import pt from "../../../../messages/pt-BR.json";

import { checkImagePrompt, composeImagePrompt, IMAGE_PROMPT_MAX, imageSubject, imagePromptParts } from "./image-prompt";
import { translator } from "@/platform/i18n/translator";

const facts = { name: "Padaria Bella Paulista", category: "Padaria", city: "São Paulo" };

describe("default image prompt", () => {
  it("is written in the post language from the business and the post, with the safe style", () => {
    for (const language of ["en", "pt-BR", "es"] as const) {
      const parts = imagePromptParts(translator(language, "app.calendario.aiImage.prompt"), facts);
      const prompt = composeImagePrompt(parts, imageSubject("Sourdough Saturday", "Fresh sourdough every Saturday at 7. Come early."));
      assert.ok(prompt.includes("Padaria Bella Paulista"), language);
      assert.ok(prompt.includes("São Paulo"), language);
      assert.ok(prompt.includes("Sourdough Saturday"), language);
      assert.ok(prompt.includes("Fresh sourdough every Saturday at 7."), language);
      assert.ok(!prompt.includes("Come early"), language);
      const style = { en: en.app.calendario.aiImage.prompt.style, "pt-BR": pt.app.calendario.aiImage.prompt.style, es: es.app.calendario.aiImage.prompt.style }[language];
      assert.ok(prompt.endsWith(style), language);
      assert.deepEqual(checkImagePrompt(prompt, facts.name), { ok: true, prompt }, language);
    }
  });

  it("leaves out a missing category or city and stays under the limit", () => {
    const parts = imagePromptParts(translator("en", "app.calendario.aiImage.prompt"), { name: "Bakery", category: null, city: null });
    const prompt = composeImagePrompt(parts, imageSubject("x".repeat(80), "y ".repeat(2000)));
    assert.ok(!prompt.includes("null"));
    assert.ok(!prompt.includes(", ,"));
    assert.ok([...prompt].length <= IMAGE_PROMPT_MAX);
    assert.ok(prompt.endsWith(en.app.calendario.aiImage.prompt.style));
  });
});

describe("image prompt safety", () => {
  const refused = (prompt: string) => {
    const result = checkImagePrompt(prompt, facts.name);
    return result.ok ? null : result.error;
  };

  it("asks for a few words and caps the length", () => {
    assert.equal(refused("cat"), "short");
    assert.equal(refused("a".repeat(IMAGE_PROMPT_MAX + 1)), "long");
  });

  it("refuses real, famous or named people in the three languages", () => {
    assert.equal(refused("A portrait of Taylor Swift eating our bread"), "person");
    assert.equal(refused("Foto do presidente Lula na padaria"), "person");
    assert.equal(refused("Una celebridad famosa probando el pan"), "person");
    assert.equal(refused("A photo of a famous actor at the counter"), "person");
  });

  it("refuses other brands and logos", () => {
    assert.equal(refused("Our bread next to a Coca-Cola bottle"), "brand");
    assert.equal(refused("Pão com o logotipo da Nike"), "brand");
    assert.equal(refused("Put the Starbucks logo on the cup"), "brand");
    assert.equal(refused("Una bolsa con la marca Adidas"), "brand");
  });

  it("refuses images made of text", () => {
    assert.equal(refused('A poster with the text "50% off all bread this week"'), "text");
    assert.equal(refused("Um cartaz escrito promoção de pães"), "text");
    assert.equal(refused("Menu board with prices and typography"), "text");
    assert.equal(refused("Un letrero con la frase pan fresco"), "text");
  });

  it("lets through negations, the business name and ordinary scenes", () => {
    assert.equal(refused("Warm bread on a wooden counter, morning light. No logos, no text, no faces of real people."), null);
    assert.equal(refused("Pães quentes no balcão. Sem texto, sem logotipos e sem rostos de pessoas reais."), null);
    assert.equal(refused("A baker's hands shaping dough, seen from above"), null);
    assert.equal(checkImagePrompt("The Nike Bakery storefront at dusk", "Nike Bakery").ok, true);
  });
});
