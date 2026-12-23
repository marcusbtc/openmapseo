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
const directory = mkdtempSync(path.join(tmpdir(), "ai-recommendations-"));
process.env.DATABASE_URL = `file:${path.join(directory, "recommendations.db")}`;
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { getRecommendations, runRecommendations } = await import("./service");

type Request = { system: string; user: string; maxTokens: number };

const ACTIONS = [
  { title: "Write a description", detail: "The description is missing and costs 12 points.", screen: "profile" },
  { title: "Reply to reviews", detail: "Only 40% of reviews have a reply.", screen: "reviews" },
  { title: "Post every week", detail: "No post in the last 30 days.", screen: "posts" },
  { title: "Add photos", detail: "The profile has 4 photos.", screen: "profile" },
  { title: "Track padaria campinas", detail: "SoLV is 22%.", screen: "campaigns" },
];

const answer = (value: unknown): AiAnswer => ({ ok: true, text: JSON.stringify(value), inputTokens: 1500, outputTokens: 700 });

function model(reply: (request: Request) => AiAnswer) {
  const calls: Request[] = [];
  return { calls, deps: { config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" }, ask: async (_c: unknown, r: Request) => (calls.push(r), reply(r)) } };
}

const PROFILE_JSON = {
  placeId: "ChIJ-example-largo",
  name: "Padaria do Largo",
  claimed: true,
  primaryCategory: "Bakery",
  additionalCategories: [],
  description: null,
  phone: "+55 19 3232-4545",
  site: "https://largo.example",
  daysWithHours: 7,
  fullAddress: true,
  photoCount: 4,
  hasCover: true,
  googleRating: 4.3,
  reviewCount: 128,
  attributes: [],
  services: [],
};

let serial = 0;

async function account(balance: number, withReading = true) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Bakery ${serial}` } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria do Largo", city: "Campinas", category: "Bakery", source: "manual", favorite: true } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  if (withReading) {
    await db.healthReading.create({ data: { accountId: created.id, profileId: profile.id, reference: `h-${serial}`, score: 70, missing: 2, partial: 1, profileJson: JSON.stringify(PROFILE_JSON), readAt: new Date("2026-12-10T10:00:00Z") } });
  }
  return { accountId: created.id, profileId: profile.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("recommendations from stored readings", () => {
  it("builds the list once, charges one AI draft and serves it free until a new reading arrives", async () => {
    const { accountId, profileId } = await account(5);
    const ai = model(() => answer({ actions: ACTIONS }));
    const before = await getRecommendations(accountId, profileId);
    assert.ok(before);
    assert.equal(before.actions.length, 0);
    assert.equal(before.upToDate, false);
    assert.equal(before.hasReadings, true);

    const built = await runRecommendations(accountId, profileId, "en", "rec-key-1", ai.deps);
    assert.ok(built.ok);
    assert.equal(built.charged, 1);
    assert.equal(built.actions.length, 5);
    assert.equal(ai.calls.length, 1);
    assert.match(ai.calls[0].user, /"score":\d+/);
    assert.match(ai.calls[0].user, /"item":"descricao"/);
    assert.equal(await balanceOf(accountId), 4);

    const again = await runRecommendations(accountId, profileId, "en", "rec-key-2", ai.deps);
    assert.ok(again.ok);
    assert.equal(again.charged, 0);
    assert.equal(again.cached, true);
    assert.equal(ai.calls.length, 1);
    assert.equal(await balanceOf(accountId), 4);
    const cached = await getRecommendations(accountId, profileId);
    assert.equal(cached?.upToDate, true);
    assert.equal(cached?.sameLanguage, true);
    assert.equal((await getRecommendations(accountId, profileId, "es"))?.sameLanguage, false);
    assert.deepEqual(cached?.actions.map((a) => a.screen), ["profile", "reviews", "posts", "profile", "campaigns"]);

    await db.gridReading.create({
      data: { accountId, profileId, reference: "g-1", keyword: "padaria campinas", size: 3, source: "real", pointsJson: JSON.stringify([1, 4, null].map((rank, i) => ({ row: 0, column: i, latitude: -22.9, longitude: -47.06 + i / 100, rank }))), average: 3, nearAverage: 3, inTop3: 1, inTop20: 2, total: 3, readAt: new Date("2026-12-12T10:00:00Z") },
    });
    assert.equal((await getRecommendations(accountId, profileId))?.upToDate, false);
    const fresh = await runRecommendations(accountId, profileId, "en", "rec-key-3", ai.deps);
    assert.ok(fresh.ok);
    assert.equal(fresh.charged, 1);
    assert.equal(ai.calls.length, 2);
    assert.match(ai.calls[1].user, /"keyword":"padaria campinas","arp":2.5,"atrp":[\d.]+,"solv":33/);
  });

  it("refunds a failed list and charges nothing without readings, credits or an AI key", async () => {
    const { accountId, profileId } = await account(5);
    const failed = await runRecommendations(accountId, profileId, "pt-BR", "rec-fail", model(() => answer({ actions: ACTIONS.slice(0, 2) })).deps);
    assert.deepEqual(failed, { ok: false, error: "ai" });
    assert.equal(await balanceOf(accountId), 5);
    const bare = await account(5, false);
    assert.deepEqual(await runRecommendations(bare.accountId, bare.profileId, "en", "rec-none", model(() => answer({ actions: ACTIONS })).deps), { ok: false, error: "no_readings" });
    const broke = await account(0);
    assert.deepEqual(await runRecommendations(broke.accountId, broke.profileId, "en", "rec-broke", model(() => answer({ actions: ACTIONS })).deps), { ok: false, error: "balance" });
    assert.deepEqual(await runRecommendations(accountId, profileId, "en", "rec-off", { ...model(() => answer({ actions: ACTIONS })).deps, config: null }), { ok: false, error: "off" });
    assert.equal(await runRecommendations(accountId, "not-a-profile", "en", "rec-x", model(() => answer({ actions: ACTIONS })).deps).then((r) => (r.ok ? "ok" : r.error)), "no_profile");
  });
});
