import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { translator } from "@/platform/i18n/translator";

const FREE_TEXTS: [string, Record<string, string | number>][] = [
  ["pre.search.button", { n: 0 }],
  ["pre.search.hint", { n: 0 }],
  ["pre.search.found", { n: 2, charged: 0 }],
  ["leads.historyMeta", { n: 12, credits: 0 }],
  ["grid.levelOption.standard", { credits: 0, points: 3 }],
  ["grid.levelOption.premium", { credits: 0, points: 1 }],
  ["grid.levelOption.ultra", { credits: 0, points: 1 }],
  ["motores.run", { n: 0 }],
  ["motores.confirmTitle", { n: 0 }],
  ["motores.confirm", { n: 0 }],
  ["motores.confirmTextFree", {}],
  ["motores.failedFree", {}],
  ["reviews.draftButton", { credits: 0 }],
  ["aiOverview.done", { done: 4, cited: 2, credits: 0 }],
  ["aiOverview.engineLine", { engine: "ChatGPT", credits: 0 }],
  ["aiOverview.runPriced", { credits: 0 }],
  ["aiOverview.schedule.estimate", { searches: 3, engines: 2, perRun: 0, perMonth: 0 }],
  ["aiOverview.schedule.runNow", { credits: 0 }],
  ["aiOverview.schedule.runConfirm", { credits: 0 }],
  ["rankings.done", { done: 3, found: 2, max: 100, credits: 0 }],
  ["reviewsInbox.selectedCost", { count: 3, credits: 0 }],
  ["reviewsInbox.draftGood", { count: 3, credits: 0 }],
  ["reviewsInbox.done.drafts", { drafted: 3, failed: 1, skipped: 1, charged: 0 }],
  ["protection.autoRestoreHint", { cap: 5, credits: 0, base: 0 }],
  ["reviewThemes.run", { n: 40, credits: 0 }],
  ["reviewThemes.compare", { n: 2, credits: 0 }],
  ["reviewThemes.comparePick", { credits: 0 }],
  ["reviewThemes.doneOwn", { credits: 0 }],
  ["descriptionWriter.write", { n: 0 }],
  ["recommendations.build", { n: 0 }],
  ["recommendations.update", { n: 0 }],
  ["suggestions.more", { n: 0 }],
  ["suggestions.addVolume", { n: 0 }],
  ["suggestions.volumeDone", { credits: 0 }],
  ["suggestions.ideasDone", { n: 8, credits: 0 }],
  ["keywordLists.groupAi", { n: 0 }],
  ["keywordLists.groupedAi", { credits: 0 }],
  ["keywordLists.addVolume", { n: 0 }],
  ["keywordLists.volumeAdded", { credits: 0 }],
  ["aiGrid.engineLine", { engine: "ChatGPT", credits: 0 }],
  ["aiGrid.run", { credits: 0 }],
  ["aiGrid.done", { answers: 25, saiv: 40, credits: 0, failed: 0 }],
  ["aiGrid.scheduleAdd", { credits: 0 }],
  ["aiPrompts.research", { credits: 0 }],
  ["campaigns.runNowHintFree", {}],
  ["aiPrompts.researched", { n: 20, credits: 0 }],
];

describe("texts on a server that charges nothing", () => {
  for (const locale of ["en", "pt-BR", "es"]) {
    it(`name no credits in ${locale}`, () => {
      const t = translator(locale, "app");
      const wrong = FREE_TEXTS.map(([key, values]) => `${key}: ${t(key, values)}`).filter((line) => /cr[eé]dit|cobra|charge/i.test(line.slice(line.indexOf(":"))) || /[ ·(]$/.test(line));
      assert.deepEqual(wrong, []);
    });
  }

  it("still name the price when there is one", () => {
    const t = translator("en", "app");
    assert.equal(t("recommendations.build", { n: 1 }), "Build the list · 1 credit");
    assert.equal(t("aiGrid.run", { credits: 50 }), "Read the grid (50 credits)");
    assert.equal(t("motores.confirmTitle", { n: 2 }), "Run this analysis for 2 credits?");
    assert.equal(t("rankings.done", { done: 1, found: 1, max: 100, credits: 1 }), "Done: 1 keyword checked, 1 in the top 100. 1 credit used.");
  });
});
