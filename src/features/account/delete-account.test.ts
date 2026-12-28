import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, describe, it } from "node:test";

import { prepareDatabase, setTestEnvironment, stubNextRequest } from "@/platform/auth/test-support";

import { readBaseSchema } from "../../../scripts/prisma-schema.mjs";
import { configKeysToDelete } from "./config-keys";

stubNextRequest();
setTestEnvironment();
delete process.env.STRIPE_SECRET_KEY;
const { directory, root } = prepareDatabase("delete-account-");
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { deleteAccountAfterPlans } = await import("./delete-account");

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const schema = readBaseSchema(root);
const models = [...schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)].map(([, name, body]) => ({ name, body }));

describe("delete account", () => {
  it("models tied to the account go with it", () => {
    for (const m of models.filter((x) => /^\s+accountId\s/m.test(x.body))) {
      assert.match(m.body, /\bAccount\??\s+@relation\([^)]*onDelete: Cascade/, m.name);
    }
  });

  it("a job that ends after the deletion cannot store its result", async () => {
    const { id: accountId } = await db.account.create({ data: { name: "Gone" } });
    const report = { accountId, profileId: "p1", language: "en", token: "gone", dataJson: "{}", brandJson: "{}" };
    await db.clientReport.create({ data: { ...report, period: "2027-01" } });
    assert.equal(await deleteAccountAfterPlans(accountId, undefined, async () => true), "deleted");
    await assert.rejects(db.clientReport.create({ data: { ...report, period: "2027-02", token: "late" } }));
    assert.equal(await db.clientReport.count({ where: { accountId } }), 0);
  });

  it("models tied to the user go with it", () => {
    for (const m of models.filter((x) => /^\s+userId\s/m.test(x.body))) {
      assert.match(m.body, /\bUser\??\s+@relation\([^)]*onDelete: Cascade/, m.name);
    }
  });

  it("removes the draft and every extension pairing that names the account, and nothing else", () => {
    const pairing = (accountId: string) => JSON.stringify({ accountId, exp: 1, revogadoEm: null });
    const rows = [
      { key: "ficha.rascunho.acc-1", value: "{}" },
      { key: "ficha.rascunho.acc-2", value: "{}" },
      { key: "extension.jti-active", value: pairing("acc-1") },
      { key: "extension.jti-revoked", value: JSON.stringify({ accountId: "acc-1", exp: 1, revogadoEm: 2 }) },
      { key: "extension.jti-other", value: pairing("acc-2") },
      { key: "extension.jti-broken", value: "not json" },
      { key: "extension.bug-report.r1", value: JSON.stringify({ accountId: "acc-1" }) },
      { key: "integration.email.resend", value: JSON.stringify({ accountId: "acc-1" }) },
    ];
    assert.deepEqual(configKeysToDelete("acc-1", rows), ["ficha.rascunho.acc-1", "extension.jti-active", "extension.jti-revoked"]);
  });
});

describe("an account goes only after its plan has ended", () => {
  const exists = async (accountId: string) => (await db.account.count({ where: { id: accountId } })) > 0;

  async function newAccount(planStatus?: string): Promise<string> {
    const { id } = await db.account.create({ data: { name: "Shop" } });
    if (planStatus) await db.billingSubscription.create({ data: { id: `sub-${id}`, accountId: id, customerId: `cus-${id}`, status: planStatus } });
    return id;
  }

  it("ends the plan first, then signs the person out, then deletes the account", async () => {
    const account = await newAccount("active");
    const steps: string[] = [];
    const step = (name: string) => async () => {
      steps.push(`${name}, account ${(await exists(account)) ? "kept" : "gone"}`);
      return true;
    };
    const signOut = async () => void (await step("sign-out")());
    assert.equal(await deleteAccountAfterPlans(account, signOut, step("plan")), "deleted");
    assert.deepEqual(steps, ["plan, account kept", "sign-out, account kept"]);
    assert.equal(await exists(account), false);
  });

  it("keeps the account and signs nobody out when the plan could not be ended", async () => {
    const account = await newAccount("active");
    let signedOut = false;
    const signOut = async () => {
      signedOut = true;
    };
    assert.equal(await deleteAccountAfterPlans(account, signOut, async () => false), "plan_not_canceled");
    assert.equal(await exists(account), true);
    assert.equal(signedOut, false);
    assert.equal(await db.billingSubscription.count({ where: { accountId: account } }), 1);
  });

  it("keeps an account with a stored live plan when the app cannot reach the payments", async () => {
    const account = await newAccount("trialing");
    assert.equal(await deleteAccountAfterPlans(account), "plan_not_canceled");
    assert.equal(await exists(account), true);
  });

  it("deletes an account without a plan, or with one that has ended", async () => {
    for (const planStatus of [undefined, "canceled"]) {
      const account = await newAccount(planStatus);
      assert.equal(await deleteAccountAfterPlans(account), "deleted", planStatus);
      assert.equal(await exists(account), false);
    }
  });
});
