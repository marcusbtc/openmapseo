import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ideasPrompt, pickSuggestions, readIdeas, searchTermTotals, SUGGESTIONS_MAX } from "./model";

const base = {
  businessName: "Sorriso Clínica Odontológica",
  primaryCategory: "Dentista",
  additionalCategories: ["Clínica odontológica", "Ortodontista", "Dentista"],
  searchTerms: [] as Array<{ term: string; searches: number | null; below: number | null }>,
  services: [] as string[],
  products: [] as string[],
  tracked: [] as string[],
};

describe("searches from insights", () => {
  it("adds up the months, keeps the lower bound when Google hides the number, and sorts by searches", () => {
    const totals = searchTermTotals([
      { term: "dentista", impressions: 40, below: null },
      { term: "Dentista", impressions: 25, below: null },
      { term: "aparelho dental", impressions: null, below: 15 },
      { term: "implante", impressions: 90, below: null },
      { term: "aparelho dental", impressions: null, below: 15 },
    ]);
    assert.deepEqual(totals, [
      { term: "implante", searches: 90, below: null },
      { term: "dentista", searches: 65, below: null },
      { term: "aparelho dental", searches: null, below: 15 },
    ]);
  });
});

describe("picking the suggestions", () => {
  it("starts with the main category, mixes the sources, drops repeats and the business name, and stops at the limit", () => {
    const picked = pickSuggestions({
      ...base,
      searchTerms: [
        { term: "sorriso clinica", searches: 300, below: null },
        { term: "dentista perto de mim", searches: 120, below: null },
        { term: "implante dentário", searches: 80, below: null },
        { term: "dentista", searches: 60, below: null },
        { term: "clareamento", searches: null, below: 15 },
        { term: "aparelho", searches: 20, below: null },
        { term: "canal", searches: 18, below: null },
      ],
      services: ["Limpeza", "Clareamento", "Restauração", "Prótese"],
      products: ["Escova elétrica"],
      tracked: ["dentista campinas", "implante dentario"],
    });
    assert.equal(picked.length, SUGGESTIONS_MAX);
    assert.deepEqual(picked.slice(0, 4), [
      { keyword: "dentista", source: "category", searches: 60, below: null },
      { keyword: "dentista perto de mim", source: "searchTerm", searches: 120, below: null },
      { keyword: "implante dentário", source: "searchTerm", searches: 80, below: null },
      { keyword: "aparelho", source: "searchTerm", searches: 20, below: null },
    ]);
    const keywords = picked.map((s) => s.keyword);
    assert.ok(keywords.includes("clínica odontológica"));
    assert.ok(keywords.includes("limpeza"));
    assert.ok(keywords.includes("dentista campinas"));
    assert.ok(!keywords.includes("sorriso clinica"));
    assert.equal(keywords.filter((k) => k === "implante dentário" || k === "implante dentario").length, 1);
  });

  it("keeps searches with the city even when the business name ends with it", () => {
    const picked = pickSuggestions({
      businessName: "Fetalcenter Ultrassonografia Goiânia",
      city: "Goiânia",
      primaryCategory: null,
      additionalCategories: [],
      searchTerms: [{ term: "ultrassom goiânia", searches: 80, below: null }, { term: "fetalcenter", searches: 300, below: null }],
      services: [],
      products: [],
      tracked: [],
    });
    assert.deepEqual(picked.map((s) => s.keyword), ["ultrassom goiânia"]);
  });

  it("leaves out keywords the form already has", () => {
    const picked = pickSuggestions({ ...base, exclude: ["DENTISTA"] });
    assert.deepEqual(picked.map((s) => s.keyword), ["clínica odontológica", "ortodontista"]);
  });

  it("answers nothing for a business with no data", () => {
    assert.deepEqual(pickSuggestions({ ...base, primaryCategory: null, additionalCategories: [] }), []);
  });
});

describe("AI ideas", () => {
  it("gives the model the business facts and the keywords it must not repeat", () => {
    const prompt = ideasPrompt({ name: "Sorriso", category: "Dentista", city: "Campinas", services: ["Implante"], known: ["dentista"] }, "pt-BR");
    assert.match(prompt.system, /Brazilian Portuguese/);
    assert.match(prompt.user, /Category: Dentista/);
    assert.match(prompt.user, /City: Campinas/);
    assert.match(prompt.user, /Implante/);
    assert.match(prompt.user, /Already listed: dentista/);
  });

  it("reads one idea per line, strips numbering and quotes, and drops repeats, long lines and known keywords", () => {
    const ideas = readIdeas('1. "implante dentário campinas"\n- dentista 24 horas\n* Dentista\nclareamento dental preço\n\n' + "x".repeat(90) + "\nimplante dentario campinas", ["dentista"]);
    assert.deepEqual(ideas, ["implante dentário campinas", "dentista 24 horas", "clareamento dental preço"]);
  });
});
