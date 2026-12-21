import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { analyzeAnswer, sameBusiness, sentimentOf, shareOfVoice, withAnalysis } from "./mentions";
import { parseReading } from "./read";

describe("AI answer mentions", () => {
  it("matches business names loosely: accents, case, suffixes and a dropped generic word", () => {
    assert.equal(sameBusiness("Clínica Sarraff", "clinica sarraff ltda"), true);
    assert.equal(sameBusiness("Fetalmed – Medicina Fetal", "Fetalmed Medicina Fetal Curitiba"), true);
    assert.equal(sameBusiness("Clínica Vous", "Vous Clínica de Fertilidade"), true);
    assert.equal(sameBusiness("Clínica Sarraff", "Clínica Vous"), false);
    assert.equal(sameBusiness("Odonto Prime", "Prime Burger"), false);
  });

  it("orders the businesses by where the answer names them and gives ours a position", () => {
    const text = "Para ultrassom em Curitiba: **Clínica Sarraff** é ótima. A **Fetalmed** é a melhor referência em medicina fetal. Também há a Clinica Vous.";
    const result = analyzeAnswer({ text, others: ["Clínica Sarraff"], business: "Fetalmed Medicina Fetal", known: ["Clínica Vous Fertilidade", "Maternidade Santa Brígida"] });
    assert.deepEqual(result.mentions, ["Clínica Sarraff", "Clínica Vous Fertilidade"]);
    assert.equal(result.position, 2);
    assert.equal(result.sentiment, "positive");
    assert.match(result.sentence ?? "", /Fetalmed é a melhor referência/);
  });

  it("has no position or sentiment when our business is not named", () => {
    const result = analyzeAnswer({ text: "Try **Odonto Prime** or Dente de Ouro.", others: ["Odonto Prime"], business: "Sorriso Feliz Clínica", known: ["Dente de Ouro"] });
    assert.deepEqual(result.mentions, ["Odonto Prime", "Dente de Ouro"]);
    assert.equal(result.position, null);
    assert.equal(result.sentiment, null);
  });

  it("reads sentiment in English, Portuguese and Spanish, with a simple negation", () => {
    assert.equal(sentimentOf("Fetalmed is highly recommended and well rated."), "positive");
    assert.equal(sentimentOf("Há reclamações sobre a demora no atendimento da Fetalmed."), "negative");
    assert.equal(sentimentOf("La clínica Fetalmed tiene quejas por mala atención."), "negative");
    assert.equal(sentimentOf("A Fetalmed não é recomendada para urgências."), "negative");
    assert.equal(sentimentOf("Fetalmed fica na Rua XV de Novembro."), "neutral");
  });

  it("ranks share of voice across answers, ours first when it ties", () => {
    const answers = [
      { cited: true, mentions: ["Clínica Sarraff"] },
      { cited: false, mentions: ["Clínica Sarraff", "Clínica Vous"] },
      { cited: true, mentions: [] },
      { cited: false, mentions: ["clinica sarraff"] },
    ];
    assert.deepEqual(shareOfVoice(answers, "Fetalmed"), [
      { name: "Clínica Sarraff", answers: 3, percent: 75, you: false },
      { name: "Fetalmed", answers: 2, percent: 50, you: true },
      { name: "Clínica Vous", answers: 1, percent: 25, you: false },
    ]);
    assert.deepEqual(shareOfVoice([], "Fetalmed"), []);
  });

  it("adds mentions, position and sentiment to a reading and keeps them through storage", () => {
    const reading = { hasAnswer: true, text: "A **Clínica Sarraff** e a **Fetalmed** são referência.", sources: [], others: ["Clínica Sarraff"], cited: false, siteIsSource: false };
    const analyzed = withAnalysis({ ...reading, others: ["Clínica Sarraff", "Fetalmed"] }, "Fetalmed Medicina Fetal", []);
    assert.deepEqual(analyzed.others, ["Clínica Sarraff"]);
    assert.equal(analyzed.cited, true);
    assert.equal(analyzed.position, 2);
    assert.equal(analyzed.sentiment, "positive");
    assert.deepEqual(analyzed.mentions, ["Clínica Sarraff"]);
    assert.deepEqual(parseReading(JSON.parse(JSON.stringify(analyzed))), analyzed);
    assert.deepEqual(withAnalysis({ ...reading, hasAnswer: false, text: "" }, "Fetalmed", []).mentions, []);
  });
});
