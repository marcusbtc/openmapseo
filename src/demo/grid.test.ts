import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../messages/en.json";
import es from "../../messages/es.json";
import pt from "../../messages/pt-BR.json";

import { SAMPLE_CENTER_RANK, SAMPLE_GRID_BEFORE, SAMPLE_GRID_DATA, sampleGridRanks, sampleGridStats } from "./grid";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("sample grid", () => {
  it("computes the home cards from the grid that is drawn", () => {
    const ranks = sampleGridRanks();
    assert.equal(ranks.length, 49);
    assert.equal(ranks[24], SAMPLE_CENTER_RANK);
    const inTop3 = ranks.filter((rank) => rank !== null && rank <= 3).length;
    assert.deepEqual(sampleGridStats(), { points: 49, average: 7.8, inTop3 });
    assert.equal(SAMPLE_GRID_DATA.filter((rank) => rank === "voce").length, 1);
  });

  it("keeps the earlier grid the same size and behind the current one", () => {
    const before = sampleGridRanks(SAMPLE_GRID_BEFORE);
    const now = sampleGridRanks();
    const oneKmNorth = 17;
    assert.equal(before.length, now.length);
    assert.equal(before[oneKmNorth], 3);
    assert.equal(now[oneKmNorth], 1);
    assert.ok(before.every((rank, index) => (rank ?? 21) >= (now[index] ?? 21)));
    assert.ok(sampleGridStats(SAMPLE_GRID_BEFORE).average > sampleGridStats().average);
  });

  it("the home page and the demo take the numbers from the sample modules", () => {
    const hero = read("../../site/src/components/HeroPanel.astro");
    const capabilities = read("../../site/src/components/Capabilities.astro");
    assert.match(hero, /sampleGridStats\(\)/);
    assert.match(capabilities, /sampleGridStats\(\)/);
    assert.match(capabilities, /\{SAMPLE_HEALTH_SCORE\}/);
    for (const source of [hero, capabilities]) assert.doesNotMatch(source, /decimal\.format\(\d/);
    assert.match(read("./components/screens.tsx"), /valor: SAMPLE_HEALTH_SCORE/);
    assert.match(read("../features/site/feature-figures.tsx"), /\{SAMPLE_HEALTH_SCORE\}/);
    for (const catalog of [en, pt, es]) {
      const panel = catalog.site.home.panel;
      for (const key of ["gridMeta", "rankNote", "top3Value", "top3Note", "healthNote"] as const) {
        assert.doesNotMatch(panel[key].replace(/\{[^}]*\}/g, "").replace(/100|1 km/g, ""), /\d/, `${key}: ${panel[key]}`);
      }
      assert.doesNotMatch(catalog.ceu.exemploBloco.replace(/\{[^}]*\}/g, ""), /\d/);
      assert.doesNotMatch(catalog.site.figures.health.missing.replace(/\{[^}]*\}/g, ""), /\d/);
    }
  });
});
