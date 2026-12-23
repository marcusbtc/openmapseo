import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildPlan, PLAN_TOOLS, sortForGoal } from "./plan";
import { goalsFor, NO_ANSWERS, typesFor, type Answers } from "./quiz";

const answers = (change: Partial<Answers>): Answers => ({ ...NO_ANSWERS, ...change });
const plan = (change: Partial<Answers>, context: Partial<{ hasBusiness: boolean; listId: string | null }> = {}) => buildPlan(answers(change), { hasBusiness: true, listId: null, ...context }, (key) => (key === "types.dent.lead" ? "dentist" : key));
const tools = (steps: { tool: string }[]) => steps.map((step) => step.tool);

describe("the starter plan", () => {
  it("has three different steps for every audience, type and goal", () => {
    for (const audience of ["own", "many", "shop", "agency"] as const) {
      const base = answers({ audience });
      for (const businessType of typesFor(base)) {
        for (const goal of goalsFor(base)) {
          const steps = tools(plan({ audience, businessType, goal }));
          assert.equal(new Set(steps).size, 3, `${audience} ${businessType} ${goal}: ${steps.join(", ")}`);
        }
      }
    }
  });

  it("changes with the type of business", () => {
    assert.deepEqual(tools(plan({ audience: "own", businessType: "food", goal: "rank" })), ["grid", "posts", "competitors"]);
    assert.deepEqual(tools(plan({ audience: "own", businessType: "dent", goal: "rank" })), ["grid", "services", "competitors"]);
  });

  it("opens the tools already filled in", () => {
    const [grid] = plan({ audience: "own", businessType: "food", goal: "rank", keywords: ["pizza & pasta"] }, { listId: "list1" });
    assert.equal(grid!.href, "/app/grid?q=pizza+%26+pasta&list=list1");
    assert.equal(grid!.prefilled, true);
    const [leads] = plan({ audience: "agency", businessType: "dent", goal: "lead", city: "Austin" });
    assert.equal(leads!.href, "/app/leads?term=dentist&city=Austin");
  });

  it("starts with the business when the account has none and the steps need it", () => {
    assert.deepEqual(tools(plan({ audience: "own", businessType: "food", goal: "rank" }, { hasBusiness: false })), ["connect", "grid", "posts"]);
    assert.deepEqual(tools(plan({ audience: "agency", businessType: "dent", goal: "lead" }, { hasBusiness: false })), ["leads", "preAnalysis", "proposals"]);
  });

  it("still gives a plan when every question was skipped", () => {
    assert.equal(plan({}).length, 3);
  });
});

describe("the quick tools on Home", () => {
  it("put the tools of the goal first and keep the rest in order", () => {
    const list = [PLAN_TOOLS.health, PLAN_TOOLS.competitors, PLAN_TOOLS.grid, PLAN_TOOLS.posts].map((href) => ({ href }));
    assert.deepEqual(sortForGoal(list, "rank").map((tool) => tool.href), [PLAN_TOOLS.grid, PLAN_TOOLS.competitors, PLAN_TOOLS.health, PLAN_TOOLS.posts]);
    assert.deepEqual(sortForGoal(list, null), list);
  });
});
