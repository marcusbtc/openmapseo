import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import { ESLint } from "eslint";

import { MAY_NAME_A_PAYMENT_SETTING } from "../../../scripts/no-selling-rule.mjs";

const root = path.resolve(import.meta.dirname, "../../..");
const eslint = new ESLint({ cwd: root });

async function reported(code: string, file = "src/features/insights/example.ts"): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
  assert.deepEqual(result!.messages.filter((m) => m.fatal), []);
  return result!.messages.filter((m) => m.ruleId === "local/no-selling").length;
}

const SELLS: Record<string, string> = {
  "the Stripe package": `import Stripe from "stripe"; export const a = Stripe;`,
  "a part of the Stripe package": `import type { Stripe } from "stripe/cjs/stripe.core"; export type A = Stripe;`,
  "the billing folder": `import { MONTHLY_PLANS } from "@/features/billing/offer"; export const a = MONTHLY_PLANS;`,
  "the paywall folder": `import { accountLocked } from "@/features/paywall/store"; export const a = accountLocked;`,
  "a relative path": `import { readUsd } from "../billing/usd"; export const a = readUsd;`,
  "a later import": `export const a = () => import("@/features/billing/stripe/key");`,
  "a re-export": `export { accountLocked } from "@/features/paywall/store";`,
  "a re-export of everything": `export * from "@/features/billing/offer";`,
  "a payment setting": `export const a = process.env.STRIPE_SECRET_KEY;`,
};

const FINE: Record<string, string> = {
  "the neutral modules": `import { accountLocked } from "@/platform/selling/account"; export const a = accountLocked;`,
  "the credit ledger": `import { isBillingOn } from "@/platform/credits/mode"; import { WhenBilling } from "@/features/credits/when-billing"; export const a = [isBillingOn, WhenBilling];`,
  "a test that forgets a payment setting": `delete process.env.STRIPE_SECRET_KEY;`,
  "another setting": `export const a = process.env.BILLING;`,
};

describe("lint rule that keeps selling out of the public app", () => {
  for (const [name, code] of Object.entries(SELLS)) it(`reports ${name}`, async () => assert.equal(await reported(code), 1));
  for (const [name, code] of Object.entries(FINE)) it(`allows ${name}`, async () => assert.equal(await reported(code), 0));

  it("reports a payment setting everywhere except where the app warns that nobody reads it", async () => {
    assert.equal(await reported(`export const a = Boolean(process.env.STRIPE_SECRET_KEY);`, MAY_NAME_A_PAYMENT_SETTING), 0);
  });

  it("reports a test that needs code that sells", async () => {
    assert.equal(await reported(SELLS["the billing folder"]!, "src/features/insights/example.test.ts"), 1);
  });
});
