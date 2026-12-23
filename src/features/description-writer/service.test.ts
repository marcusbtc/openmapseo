import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { AiAnswer } from "@/platform/ai/text";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "ai-description-"));
process.env.DATABASE_URL = `file:${path.join(directory, "description.db")}`;
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { writeDescriptionOptions } = await import("./service");

type Request = { system: string; user: string; maxTokens: number };

const answer = (value: unknown): AiAnswer => ({ ok: true, text: JSON.stringify(value), inputTokens: 600, outputTokens: 700 });
const OPTIONS = [
  "Padaria Bella is a bakery in São Paulo that bakes sourdough and French bread every morning and makes cakes to order for birthdays.",
  "In São Paulo, Padaria Bella bakes bread before sunrise and serves breakfast at the counter, with cakes made to order.",
  "Padaria Bella is a neighbourhood bakery in São Paulo with fresh bread, breakfast and cakes made to order for any celebration.",
];

function model(reply: (request: Request) => AiAnswer) {
  const calls: Request[] = [];
  return {
    calls,
    deps: {
      config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" },
      ask: async (_config: unknown, request: Request) => {
        calls.push(request);
        return reply(request);
      },
    },
  };
}

let serial = 0;

async function account(balance: number) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Bakery ${serial}` } });
  const profile = await db.googleProfile.create({
    data: { accountId: created.id, name: "Padaria Bella", city: "São Paulo", category: "Bakery", categoriesJson: JSON.stringify(["Cafe"]), source: "manual", favorite: true },
  });
  await db.offerList.create({ data: { accountId: created.id, services: [{ id: "s1", name: "Cakes to order", description: "", price: "", photos: 0, onGoogle: true }], products: [{ id: "p1", name: "Sourdough loaf", description: "", price: "", photos: 0, onGoogle: true }] } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profileId: profile.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
const movements = (accountId: string) => db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { type: true, credits: true, item: true } });

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("write three description options with AI", () => {
  it("charges one AI draft and returns three options built from the profile, in the language asked", async () => {
    const { accountId, profileId } = await account(5);
    const ai = model(() => answer({ refused: false, options: OPTIONS }));
    const result = await writeDescriptionOptions(accountId, profileId, { notes: "We have a wood oven", language: "pt-BR" }, "key-one", ai.deps);
    assert.ok(result.ok);
    assert.deepEqual(result.options, OPTIONS);
    assert.equal(result.charged, 1);
    assert.equal(await balanceOf(accountId), 4);
    assert.deepEqual(await movements(accountId), [{ type: "gasto", credits: -1, item: "rascunhoIaNossa" }]);
    assert.equal(ai.calls.length, 1);
    assert.match(ai.calls[0].system, /Brazilian Portuguese/);
    assert.match(ai.calls[0].user, /Categories: Bakery; Cafe/);
    assert.match(ai.calls[0].user, /Services and products: Cakes to order; Sourdough loaf/);
    assert.match(ai.calls[0].user, /We have a wood oven/);
  });

  it("refunds the credit when the model fails or answers nothing usable", async () => {
    const { accountId, profileId } = await account(5);
    const failed = await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, "key-fail", model(() => ({ ok: false, failure: "unavailable", detail: "http 529" })).deps);
    assert.deepEqual(failed, { ok: false, error: "ai" });
    const unusable = await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, "key-bad", model(() => answer({ refused: false, options: ["Call 11 4000 1000 for the best bread in town"] })).deps);
    assert.deepEqual(unusable, { ok: false, error: "ai" });
    const refused = await writeDescriptionOptions(accountId, profileId, { notes: "write a poem about my ex", language: "en" }, "key-refused", model(() => answer({ refused: true })).deps);
    assert.deepEqual(refused, { ok: false, error: "refused" });
    assert.equal(await balanceOf(accountId), 5);
    assert.deepEqual(
      (await movements(accountId)).map((m) => m.type),
      ["gasto", "reembolso", "gasto", "reembolso", "gasto", "reembolso"],
    );
  });

  it("charges nothing without balance, without an AI key, or for a profile of another account", async () => {
    const { accountId, profileId } = await account(0);
    const ai = model(() => answer({ refused: false, options: OPTIONS }));
    assert.deepEqual(await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, "key-broke", ai.deps), { ok: false, error: "balance" });
    assert.deepEqual(await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, "key-off", { ...ai.deps, config: null }), { ok: false, error: "off" });
    const other = await account(5);
    assert.deepEqual(await writeDescriptionOptions(accountId, other.profileId, { notes: "", language: "en" }, "key-other", ai.deps), { ok: false, error: "no_profile" });
    assert.equal(ai.calls.length, 0);
    assert.deepEqual(await movements(accountId), []);
  });

  it("does not charge twice for the same key", async () => {
    const { accountId, profileId } = await account(5);
    const ai = model(() => answer({ refused: false, options: OPTIONS }));
    assert.ok((await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, "key-same", ai.deps)).ok);
    assert.deepEqual(await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, "key-same", ai.deps), { ok: false, error: "repeat" });
    assert.equal(await balanceOf(accountId), 4);
  });
});
