import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

process.env.CREDIT_DISCOUNT_PERCENT = "50";
process.env.CREDIT_DISCOUNT_UNTIL = "2999-12-31";

const { ACCOUNT_ACTIONS, actionByName } = await import("./tools");
const { renderAccountApiDocs } = await import("./docs");
const { listPrice, regularPrice } = await import("@/features/gbp/prices");
const { PRICE_NOTE } = await import("./price-text");

describe("account action descriptions during a launch discount", () => {
  it("state the regular price, not the discounted one, with the note that points to get_credits", () => {
    assert.notEqual(listPrice("concorrentes"), regularPrice("concorrentes"));
    const cases = { run_health: "saude", run_competitors: "concorrentes", run_citations: "citacoes", run_lead_search: "leads" } as const;
    for (const [name, item] of Object.entries(cases)) {
      const description = actionByName(name)!.description;
      assert.match(description, new RegExp(`Costs ${regularPrice(item)} credits?\\b`), name);
      assert.ok(description.includes(PRICE_NOTE), name);
    }
  });

  it("render the same docs/account-api.md as without a discount, so docs and tools/list agree", () => {
    const docs = readFileSync(new URL("../../../docs/account-api.md", import.meta.url), "utf8");
    assert.equal(renderAccountApiDocs(ACCOUNT_ACTIONS), docs);
  });
});
