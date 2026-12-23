import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const session = new URL("../../platform/auth/session.ts", import.meta.url).href;
registerHooks({ resolve: (specifier, context, nextResolve) => nextResolve(specifier === "@/platform/auth/session" ? session : specifier, context) });
process.env.APP_SECRET = "s".repeat(40);
process.env.ANTHROPIC_API_KEY = "test-key";
const prompts: string[] = [];
globalThis.fetch = async (_, init) => {
  prompts.push(String(init?.body));
  const text = JSON.stringify({ refused: false, title: "Rye bread", text: "Fresh rye bread every day, baked at seven in the morning in our own oven.", button: "none" });
  return new Response(JSON.stringify({ content: [{ type: "text", text }], usage: { input_tokens: 5, output_tokens: 9 } }), { status: 200 });
};
const root = process.cwd();
const files = mkdtempSync(path.join(tmpdir(), "post-drafts-"));
process.chdir(files);

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { encryptSecret } = await import("@/platform/ai/vault");
const { runAccountAction } = await import("./run");
const { AccountApiError, actionByName } = await import("./tools");
const { generateAccountKey } = await import("./keys");

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(files, { recursive: true, force: true });
  removeTestDatabase();
});

async function accountWithKey() {
  const world = await twoBusinesses();
  await db.creditBalance.create({ data: { accountId: world.accountId, balance: 30 } });
  const { prefix, hash } = generateAccountKey();
  const key = await db.accountApiKey.create({ data: { accountId: world.accountId, name: "k", prefix, hash, scopes: ["read", "write", "run"], createdById: world.userId } });
  const call = async (name: string, args: Record<string, unknown>) => {
    try {
      return (await runAccountAction({ accountId: world.accountId, key, locked: false }, actionByName(name)!, args)) as Record<string, unknown>;
    } catch (error) {
      if (error instanceof AccountApiError) return { code: error.code };
      throw error;
    }
  };
  return { ...world, call };
}

async function linkSecondToGoogle(accountId: string, second: string) {
  const location = "accounts/7/locations/second";
  await db.googleProfile.update({ where: { id: second }, data: { googleLocation: location } });
  await db.connectedAccount.create({
    data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("token-for-tests"), externalAccountId: location, displayName: "Second on Google", validatedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) },
  });
}

const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);

describe("a draft written through the API", () => {
  const WAYS = [
    ["write_post_draft", { topic: "rye bread", day, language: "en", idempotency_key: "write-post-0001" }],
    ["fill_post_month", { count: 1, weekdays: ["monday"], language: "en", idempotency_key: "fill-month-0001" }],
  ] as const;

  for (const [name, args] of WAYS) {
    it(`is about the main business and can go to the only one linked to Google, with ${name}`, async () => {
      const world = await accountWithKey();
      await linkSecondToGoogle(world.accountId, world.second);
      const main = await db.googleProfile.findUniqueOrThrow({ where: { id: world.main } });
      const { post, posts } = (await world.call(name, args)) as { post?: { id: string }; posts?: Array<{ id: string }> };
      const id = post?.id ?? posts?.[0]?.id;
      assert.ok(id);
      assert.ok(prompts.at(-1)!.includes(main.name));
      assert.equal((await world.call("schedule_post", { id, time: "09:00", time_zone: "America/Chicago" })).code, undefined);
      assert.equal((await db.scheduledPost.findFirstOrThrow({ where: { accountId: world.accountId } })).profileId, world.second);
    });
  }
});
