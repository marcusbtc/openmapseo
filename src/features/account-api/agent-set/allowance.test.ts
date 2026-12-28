import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { context, db } from "../live-test-account";

const { costOnce, fixedPrice, whatItDoes } = await import("./approval-question");
const { creditsFrom, hasAgentThatAsks, offerAllowance, readAllowance, setAllowance, takeFromAllowance } = await import("./allowance");
const { ACCOUNT_ACTIONS } = await import("../tools");

const DAY_MS = 24 * 3600_000;
const actionNamed = (name: string) => ACCOUNT_ACTIONS.find((action) => action.name === name)!;

describe("credits that agents may spend without asking", () => {
  it("is zero until a person sets it", async () => {
    const { accountId } = context;
    assert.deepEqual(await readAllowance(accountId), { creditsPerDay: 0, left: 0 });
    assert.equal(await takeFromAllowance(accountId, 1), false);
  });

  it("is offered only after an agent asked for an approval", async () => {
    const { accountId } = context;
    assert.equal(await hasAgentThatAsks(accountId), false);
    const { id } = await db.agentApproval.create({ data: { accountId, agentId: "agent", agentName: "Agent", callHash: "hash", requestJson: "{}" } });
    assert.equal(await hasAgentThatAsks(accountId), true);
    await db.agentApproval.delete({ where: { id } });
    await offerAllowance(accountId);
    assert.equal(await hasAgentThatAsks(accountId), true);
    assert.deepEqual(await readAllowance(accountId), { creditsPerDay: 0, left: 0 });
    await db.agentAllowance.delete({ where: { accountId } });
  });

  it("stops at the limit, also with many calls at once, and starts again after a day", async () => {
    const { accountId } = context;
    const start = new Date("2026-12-01T10:00:00Z");
    await setAllowance(accountId, "person", 40, start);
    const taken = await Promise.all(Array.from({ length: 6 }, () => takeFromAllowance(accountId, 17, start)));
    assert.equal(taken.filter(Boolean).length, 2);
    assert.deepEqual(await readAllowance(accountId, start), { creditsPerDay: 40, left: 6 });
    const nextDay = new Date(start.getTime() + DAY_MS);
    assert.equal(await takeFromAllowance(accountId, 17, nextDay), true);
    assert.deepEqual(await readAllowance(accountId, nextDay), { creditsPerDay: 40, left: 23 });
  });

  it("keeps what was spent today when the limit changes", async () => {
    const { accountId } = context;
    const now = new Date();
    await db.agentAllowance.deleteMany({ where: { accountId } });
    await setAllowance(accountId, "person", 50, now);
    await takeFromAllowance(accountId, 30, now);
    await setAllowance(accountId, "person", 35, now);
    assert.deepEqual(await readAllowance(accountId, now), { creditsPerDay: 35, left: 5 });
    await setAllowance(accountId, "person", 0, now);
    assert.equal(await takeFromAllowance(accountId, 1, now), false);
  });

  it("takes only whole numbers from the form", () => {
    assert.deepEqual(["50", "", " 7 ", "-1", "1.5", "1e3", "999999", null].map(creditsFrom), [50, 0, 7, null, null, null, null, 0]);
  });

  it("covers one read with a known price, and never a campaign, a post or a deletion", async () => {
    const cost = async (name: string, args: Record<string, unknown>) => costOnce(await whatItDoes(context, actionNamed(name), args));
    assert.equal(await cost("run_grid", { keyword: "bakery", size: 7 }), 17);
    assert.equal(await cost("run_health", {}), fixedPrice("run_health", {}));
    assert.equal(await cost("create_campaign", { keywords: ["bakery"], size: 7 }), null);
    assert.equal(await cost("delete_campaign", { id: "x" }), null);
    assert.equal(await cost("write_business_description", { text: "Bread" }), null);
    assert.equal(await cost("run_ai_overview", { searches: ["bakery"] }), null);
  });

  it("knows the same prices as the descriptions of the tools", () => {
    for (const { name, description } of ACCOUNT_ACTIONS) {
      const price = fixedPrice(name, { keywords: ["one"] });
      if (price !== null && !description.includes(`${price} credit`)) assert.fail(`${name} costs ${price}, and its description has another price: ${description}`);
    }
  });
});
