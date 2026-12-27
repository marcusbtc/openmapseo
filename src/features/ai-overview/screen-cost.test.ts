import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { activeDiscount, discounted } from "@/platform/selling/discount";
import { rateFor } from "@/features/gbp/prices";
import { runCost as rankCost } from "@/features/organic-rank/track";

import { enginePrices } from "./charges";
import { runCost } from "./check";
import { engineRunCost } from "./engine-cost";
import { AI_ENGINES } from "./read";

const billing = process.env.BILLING;

afterEach(() => {
  if (billing === undefined) delete process.env.BILLING;
  else process.env.BILLING = billing;
});

describe("the cost a screen sends is the cost the server confirms", () => {
  for (const [name, mode] of [["on", ""], ["off", "off"]] as const) {
    it(`for AI answers with billing ${name}`, () => {
      process.env.BILLING = mode;
      assert.equal(engineRunCost(3, AI_ENGINES, enginePrices(), activeDiscount(new Date())), runCost(3, AI_ENGINES));
    });

    it(`for rankings with billing ${name}`, () => {
      process.env.BILLING = mode;
      assert.equal(discounted(4 * rateFor("posicaoOrganica"), activeDiscount(new Date())), rankCost(4));
    });
  }
});
