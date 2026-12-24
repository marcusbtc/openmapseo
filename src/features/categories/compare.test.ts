import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { analysisRows, compareCategories, sameName, storedCategories, type GridSource, type OwnCategories } from "./compare";

const OWN: OwnCategories = {
  allLanguages: true,
  complete: true,
  list: [
    { label: "Clínica médica", names: ["Medical clinic", "Clínica médica"], role: "primary" },
    { label: "Obstetra", names: ["Obstetrician", "Obstetra"], role: "additional" },
  ],
};

type Rival = [name: string, category: string | null, ranks: Array<number | null>];

function grid(own: Array<number | null>, ...rivals: Rival[]): GridSource {
  return {
    pontos: own.map((rank) => ({ rank })),
    concorrentes: rivals.map(([name, category, ranks]) => ({ key: name, name, category, rating: null, reviews: null, ranks })),
  };
}

describe("categories: comparison with the businesses in the top 3", () => {
  it("compares names without accents, case or punctuation", () => {
    assert.equal(sameName("  Centro de Diagnósticos "), sameName("centro de diagnosticos"));
    assert.equal(sameName("Women's health clinic"), sameName("women’s  health clinic"));
    assert.notEqual(sameName("Bakery"), sameName("Bakery shop"));
  });

  it("takes the saved categories when Google does not answer, in the one language they were saved in", () => {
    assert.deepEqual(storedCategories(null, false), { list: [], allLanguages: false, complete: true });
    assert.deepEqual(storedCategories({ principal: "Bakery", extras: ["Cake shop"] }, false), {
      list: [
        { label: "Bakery", names: ["Bakery"], role: "primary" },
        { label: "Cake shop", names: ["Cake shop"], role: "additional" },
      ],
      allLanguages: false,
      complete: true,
    });
  });

  it("does not call a category missing when the list of a Google profile was not read just now", () => {
    const source = grid([null, null], ["Corner cakes", "Cake shop", [1, 1]], ["Old bakery", "Bakery", [2, 2]]);
    const states = (managed: boolean, extras: string[]) => compareCategories(source, storedCategories({ principal: "Bakery", extras }, managed)).rows.map((row) => [row.category, row.state]);
    for (const extras of [[], ["Confeitaria"]]) {
      assert.deepEqual(states(true, extras), [["Bakery", "primary"], ["Cake shop", "unknown"]]);
      assert.deepEqual(states(false, extras), [["Bakery", "primary"], ["Cake shop", "missing"]]);
      assert.equal(compareCategories(source, storedCategories({ principal: "Bakery", extras }, true)).verdict.kind, "unclear");
    }
  });

  it("suggests the category of the leader when the profile does not have it", () => {
    const result = compareCategories(grid([1, 5, null], ["Lab One", "Diagnostic center", [2, 1, 3]], ["Clinic Two", "Medical clinic", [3, 2, 9]]), OWN);
    assert.deepEqual([result.own, result.total], [1, 3]);
    assert.deepEqual(result.verdict, { kind: "add", leader: "Lab One", leaderPoints: 3, category: "Diagnostic center" });
    assert.deepEqual(result.rows, [
      { category: "Diagnostic center", businesses: 1, points: 3, state: "missing", suggested: true },
      { category: "Clínica médica", businesses: 1, points: 2, state: "primary", suggested: false },
    ]);
  });

  it("recognizes an own category in any language and shows the name the person knows", () => {
    const result = compareCategories(grid([null, null], ["Clinic Two", "Obstetrician", [1, 1]], ["Clinic Three", "obstetra", [2, 9]]), OWN);
    assert.deepEqual(result.rows, [{ category: "Obstetra", businesses: 2, points: 2, state: "additional", suggested: false }]);
    assert.deepEqual(result.verdict, { kind: "have", leader: "Clinic Two", leaderPoints: 2, category: "Obstetra" });
  });

  it("suggests nothing when no business is in the top 3 at more points", () => {
    assert.deepEqual(compareCategories(grid([1, 1, 9], ["Lab One", "Diagnostic center", [2, 2, 9]]), OWN).verdict, { kind: "ahead" });
    assert.deepEqual(compareCategories(grid([1, 3], ["Lab One", "Diagnostic center", [2, 1]]), OWN).verdict, { kind: "all" });
    assert.equal(compareCategories(grid([1, 1, 9], ["Lab One", "Diagnostic center", [2, 2, 9]]), OWN).rows.some((r) => r.suggested), false);
  });

  it("says when nobody is in the top 3", () => {
    const result = compareCategories(grid([null, 8], ["Lab One", "Diagnostic center", [5, null]]), OWN);
    assert.deepEqual([result.verdict, result.rows, result.businesses], [{ kind: "empty" }, [], []]);
  });

  it("does not guess when the leader has no category", () => {
    const result = compareCategories(grid([9, 9], ["Lab One", null, [1, 1]], ["Clinic Two", "Diagnostic center", [2, 9]]), OWN);
    assert.deepEqual(result.verdict, { kind: "unclear", leader: "Lab One", leaderPoints: 2 });
    assert.deepEqual(result.rows.map((r) => [r.category, r.suggested]), [["Diagnostic center", false]]);
    assert.equal(result.businesses.length, 2);
  });

  it("calls a category missing only when the names are comparable", () => {
    const portuguese: OwnCategories = { allLanguages: false, complete: true, list: [{ label: "Clínica médica", names: ["Clínica médica"], role: "primary" }] };
    const english = compareCategories(grid([9], ["Lab One", "Medical clinic", [1]]), portuguese);
    assert.deepEqual([english.rows[0]!.state, english.verdict.kind], ["unknown", "unclear"]);
    const sameLanguage = compareCategories(grid([9, 9], ["Lab One", "Centro de diagnósticos", [1, 1]], ["Clinic Two", "Clínica médica", [2, 9]]), portuguese);
    assert.deepEqual([sameLanguage.rows.map((r) => r.state), sameLanguage.verdict.kind], [["missing", "primary"], "add"]);
  });

  it("counts a point once per category and breaks a tie by the better position", () => {
    const result = compareCategories(grid([9, 9], ["Second", "Bakery", [2, 2]], ["First", "Diagnostic center", [1, 1]], ["Third", "Bakery", [3, 3]]), OWN);
    assert.equal(result.verdict.kind === "add" && result.verdict.leader, "First");
    assert.deepEqual(result.rows.map((r) => [r.category, r.businesses, r.points]), [["Bakery", 2, 2], ["Diagnostic center", 1, 2]]);
  });

  it("keeps the suggested category in a long list", () => {
    const many = Array.from({ length: 10 }, (_, i): Rival => [`Shop ${i}`, `Common ${i}`, [2, null, null]]);
    const twins = many.map(([name, category], i): Rival => [`${name} twin`, category, i < 9 ? [null, 2, 2] : [null, null, null]]);
    const result = compareCategories(grid([9, 9, 9], ["Leader", "Diagnostic center", [9, 1, 1]], ...many, ...twins), OWN);
    assert.equal(result.rows.length, 9);
    assert.deepEqual(result.rows.filter((r) => r.suggested).map((r) => r.category), ["Diagnostic center"]);
  });

  it("suggests from the paid analysis only what is common and missing", () => {
    const rows = analysisRows({ total: 10, counts: [
      { categoria: "Medical clinic", principal: 5, adicional: 1, total: 6 },
      { categoria: "Diagnostic center", principal: 1, adicional: 2, total: 3 },
      { categoria: "Hospital", principal: 0, adicional: 2, total: 2 },
    ] }, OWN);
    assert.deepEqual(rows, [
      { category: "Clínica médica", businesses: 6, state: "primary", suggested: false },
      { category: "Diagnostic center", businesses: 3, state: "missing", suggested: true },
      { category: "Hospital", businesses: 2, state: "missing", suggested: false },
    ]);
  });
});
