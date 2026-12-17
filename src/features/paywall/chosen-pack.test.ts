import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { MONTHLY_PLANS, PAY_AS_YOU_GO, chosenOffer } from "@/features/billing/offer";
import { APPROVED_PACKS } from "@/features/gbp/prices";

import { chosenPackParam, signupHref } from "./chosen-pack";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("offer chosen on the public site", () => {
  it("links every plan and pay as you go to sign-up with its id", () => {
    for (const id of [...MONTHLY_PLANS.map((plan) => plan.id), PAY_AS_YOU_GO.id]) {
      assert.equal(signupHref(id), `/signup?pack=${id}`);
      assert.equal(chosenPackParam(id), id);
      assert.ok(chosenOffer(id), id);
    }
    assert.equal(chosenOffer(APPROVED_PACKS[0].id), null);
  });

  it("ignores a pack value that is not a plain id", () => {
    assert.equal(chosenPackParam(null), null);
    assert.equal(chosenPackParam(""), null);
    assert.equal(chosenPackParam("x;y"), null);
    assert.equal(chosenPackParam("A".repeat(10)), null);
    assert.equal(chosenPackParam("a".repeat(65)), null);
  });

  it("the middleware remembers the choice and /activate preselects it", () => {
    assert.match(read("../../middleware.ts"), /route === SIGNUP_PATH \? chosenPackParam\(request\.nextUrl\.searchParams\.get\("pack"\)\)/);
    const activate = read("../../app/activate/page.tsx");
    assert.match(activate, /chosenOffer\(\(await cookies\(\)\)\.get\(CHOSEN_PACK_COOKIE\)\?\.value \?\? ""\)/);
    assert.match(read("./screen.tsx"), /chosen=\{chosen\}/);
    const cards = read("../site/offer-cards.tsx");
    assert.match(cards, /href=\{signupHref\(plan\.id\)\}/);
    assert.match(cards, /href=\{signupHref\(PAY_AS_YOU_GO\.id\)\}/);
    for (const file of ["../site/plans.tsx", "../../app/(site)/demo/page.tsx", "../../app/(site)/features/[slug]/page.tsx"]) {
      assert.match(read(file), /<OfferCards/, file);
    }
  });
});
