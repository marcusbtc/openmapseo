import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { NextRequest, NextResponse } = await import("next/server");
const { CHECKOUT_ACTIONS, PORTAL_ACTIONS, PURCHASE_ACTIONS } = await import("@/features/account-api/tools/purchase-tools");
const { MCP_INSTRUCTIONS, NEW_PERSON_STEPS } = await import("@/features/mcp-auth/instructions");
const { db } = await import("@/platform/db/db");
const { LOCKED_PATH, LOCKED_STEPS, accountHasPaid, accountLocked, actionOpenWhileLocked, endLivePlans, hasLivePlan, paymentsHeld, warnAboutUnusedSalesSettings } = await import("./account");
const { activeDiscount, discounted } = await import("./discount");
const { LockedExtension, chosenOfferText, regularPriceTemplate } = await import("./screens");
const { rememberChosenOffer } = await import("./visit");

const accounts: string[] = [];

async function accountWithPlan(status: string | null): Promise<string> {
  const { id } = await db.account.create({ data: { name: "Seam" } });
  accounts.push(id);
  if (status) await db.billingSubscription.create({ data: { id: `sub_${crypto.randomUUID()}`, accountId: id, customerId: "cus_seam", status } });
  return id;
}

function warningsWith(settings: Record<string, string>): string[] {
  const warn = console.warn;
  const lines: string[] = [];
  delete process.env.STRIPE_SECRET_KEY;
  Object.assign(process.env, settings);
  console.warn = (line: string) => void lines.push(line);
  try {
    warnAboutUnusedSalesSettings();
  } finally {
    console.warn = warn;
    delete process.env.STRIPE_SECRET_KEY;
  }
  return lines;
}

after(async () => {
  await db.account.deleteMany({ where: { id: { in: accounts } } });
});

describe("an app that sells nothing", () => {
  it("locks no account and holds none", async () => {
    const id = await accountWithPlan(null);
    assert.equal(await accountLocked(id), false);
    assert.equal(await accountHasPaid(id), true);
    assert.equal(await paymentsHeld(db, id), false);
    assert.equal(LOCKED_PATH, "/app");
    assert.deepEqual(LOCKED_STEPS, []);
    assert.equal(actionOpenWhileLocked("run_grid"), true);
  });

  it("refuses to end a plan that was sold before, because it cannot cancel it", async () => {
    for (const status of ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"]) {
      const id = await accountWithPlan(status);
      assert.equal(await hasLivePlan(id), true, status);
      assert.equal(await endLivePlans(id), false, status);
    }
    for (const status of [null, "canceled", "incomplete_expired"]) {
      const id = await accountWithPlan(status);
      assert.equal(await hasLivePlan(id), false, String(status));
      assert.equal(await endLivePlans(id), true, String(status));
    }
  });

  it("has no discount and no text about an offer", async () => {
    assert.equal(activeDiscount(), null);
    assert.equal(discounted(75, null), 75);
    assert.equal(discounted(75, { percent: 50, until: "2099-01-01" }), 38);
    assert.equal(await regularPriceTemplate(), "");
    assert.equal(await chosenOfferText("payg"), null);
    assert.equal(await LockedExtension(), null);
  });

  it("remembers no chosen offer", () => {
    const response = NextResponse.next();
    assert.equal(rememberChosenOffer(new NextRequest("http://localhost/signup?pack=payg"), "/signup", response), response);
    assert.deepEqual(response.cookies.getAll(), []);
  });

  it("gives an agent no tool and no step to buy", () => {
    assert.deepEqual([...PURCHASE_ACTIONS, ...CHECKOUT_ACTIONS, ...PORTAL_ACTIONS], []);
    assert.doesNotMatch(NEW_PERSON_STEPS, /\bbuy\b/i);
    assert.doesNotMatch(MCP_INSTRUCTIONS, /\bbuy\b|checkout|credit pack/i);
  });

  it("warns at the start about a payment key that nobody reads", () => {
    assert.deepEqual(warningsWith({}), []);
    const warnings = warningsWith({ STRIPE_SECRET_KEY: "sk_test_seam" });
    assert.equal(warnings.length, 1);
    assert.doesNotMatch(warnings[0]!, /sk_test_seam/);
  });
});
