import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_PROMPTS, cleanPrompts, parsePromptAnswer, researchRequest } from "./model";

describe("AI prompt research", () => {
  it("keeps up to 30 distinct prompts, trimmed and without numbering or quotes", () => {
    assert.equal(MAX_PROMPTS, 30);
    assert.deepEqual(cleanPrompts(["  Qual a melhor clínica  ", "qual a melhor clinica", "", "x", 4, "Onde fazer ultrassom 4D?"]), ["Qual a melhor clínica", "Onde fazer ultrassom 4D?"]);
    assert.equal(cleanPrompts(Array.from({ length: 40 }, (_, i) => `prompt number ${i}`)).length, 30);
  });

  it("reads the model's answer line by line", () => {
    const answer = '```\n1. "Qual a melhor clínica de ultrassom em Curitiba?"\n2) Onde fazer morfológico perto do Batel?\n- Preço de ultrassom 4D em Curitiba\n\nHere are your prompts:\n```';
    assert.deepEqual(parsePromptAnswer(answer), ["Qual a melhor clínica de ultrassom em Curitiba?", "Onde fazer morfológico perto do Batel?", "Preço de ultrassom 4D em Curitiba"]);
  });

  it("asks in the user's language with the business facts and the stored keywords", () => {
    const request = researchRequest({ name: "Fetalmed", categories: ["Clínica de ultrassom"], services: ["Morfológico"], city: "Curitiba", keywords: ["ultrassom 4d curitiba"], language: "pt-BR" });
    assert.match(request.system, /20/);
    assert.match(request.user, /Curitiba/);
    assert.match(request.user, /Morfológico/);
    assert.match(request.user, /ultrassom 4d curitiba/);
    assert.match(request.user, /Brazilian Portuguese/);
    assert.doesNotMatch(request.user, /Fetalmed/);
  });
});
