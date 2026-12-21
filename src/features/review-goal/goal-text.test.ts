import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { readGoalInput, recoverFromOneStar, reviewGoal } from "./goal";
import { goalAnswer, goalTemplates } from "./goal-text";

const answer = (locale: (typeof LOCALES)[number], raw: Parameters<typeof readGoalInput>[0]) => goalAnswer(raw, goalTemplates(translator(locale, "reviewGoal")), locale);

describe("the calculator text outside React", () => {
  it("says what the app says for one review, many reviews and thousands", () => {
    for (const locale of LOCALES) {
      const t = translator(locale, "reviewGoal");
      const num = (n: number) => n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      for (const input of [{ rating: 4.3, count: 128, target: 4.8 }, { rating: 4.7, count: 2, target: 4.8 }, { rating: 4.2, count: 90_000, target: 4.9 }]) {
        const needed = reviewGoal(input).needed ?? 0;
        const expected = t("needed", { n: needed, rating: num(input.rating), target: num(input.target), total: (input.count + needed).toLocaleString(locale) });
        assert.deepEqual(answer(locale, { rating: String(input.rating), count: String(input.count), target: String(input.target) }), { ok: true, number: needed.toLocaleString(locale), text: expected }, `${locale} ${input.count}`);
      }
    }
  });

  it("explains a target that is reached, out of reach or not typed right", () => {
    for (const locale of LOCALES) {
      const t = translator(locale, "reviewGoal");
      assert.deepEqual(answer(locale, { rating: "4.9", count: "10", target: "4.8" }), { ok: true, number: null, text: t("already", { rating: (4.9).toLocaleString(locale), target: (4.8).toLocaleString(locale) }) });
      assert.deepEqual(answer(locale, { rating: "4.9", count: "10", target: "5" }), { ok: true, number: null, text: t("impossible") });
      assert.deepEqual(answer(locale, { rating: "", count: "0", target: "4.8" }), { ok: true, number: null, text: t("first") });
      for (const [field, raw] of [["rating", { rating: "7", count: "10", target: "4.8" }], ["count", { rating: "4", count: "1.5", target: "4.8" }], ["target", { rating: "4", count: "10", target: "x" }]] as const) {
        assert.deepEqual(answer(locale, raw), { ok: false, number: null, text: t(`errors.${field}`) });
      }
    }
  });

  it("counts the five-star reviews that cancel out one one-star review", () => {
    assert.deepEqual([4, 4.5, 4.8].map(recoverFromOneStar), [3, 7, 19]);
    for (const rating of [3.7, 4, 4.3, 4.5, 4.8, 4.9]) {
      const n = recoverFromOneStar(rating);
      const after = (extra: number) => (rating * 200 + 1 + 5 * extra) / (201 + extra);
      assert.ok(after(n) + 1e-9 >= rating, `${rating}`);
      assert.ok(after(n - 1) < rating, `${rating}`);
    }
  });
});
