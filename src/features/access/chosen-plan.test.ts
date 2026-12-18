import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chosenPlanText } from "./chosen-plan";

const t = (key: string, values?: Record<string, string | number>) => `${key} ${JSON.stringify(values ?? {})}`;

describe("plan chosen on the pricing page", () => {
  it("names the monthly plan and its price with the processing fee", () => {
    assert.equal(chosenPlanText("omseo_sub_4000_monthly", "en", t, 8), 'signupChosenPlan {"credits":4000,"price":"US$\u00a054"}');
  });
  it("names pay as you go with its lowest price with the fee", () => {
    assert.equal(chosenPlanText("payg", "pt-BR", t, 8), 'signupChosenPayg {"price":"US$\u00a010,80"}');
  });
  it("says nothing for no choice or an unknown one", () => {
    for (const value of [undefined, "", "omseo_sub_1_monthly", "<script>"]) assert.equal(chosenPlanText(value, "en", t, 8), null, String(value));
  });
});
