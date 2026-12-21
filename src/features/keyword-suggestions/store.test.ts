import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { AnthropicAnswer } from "@/platform/ai/anthropic";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "keyword-suggestions-"));
process.env.DATABASE_URL = `file:${path.join(directory, "suggestions.db")}`;
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
delete process.env.MONID_API_KEY;
delete process.env.DATAFORSEO_LOGIN;
delete process.env.DATAFORSEO_PASSWORD;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { keywordIdeas, keywordSuggestions, suggestionVolumes } = await import("./store");

type Request = { system: string; user: string; maxTokens: number };

function model(reply: () => AnthropicAnswer) {
  const calls: Request[] = [];
  return { calls, deps: { config: { apiKey: "test", model: "test-model" }, ask: async (_c: unknown, r: Request) => (calls.push(r), reply()) } };
}

async function business(balance = 5) {
  const account = await db.account.create({ data: { name: "Dental group" } });
  const profile = await db.googleProfile.create({
    data: { accountId: account.id, name: "Sorriso Odonto", city: "Campinas", category: "Dentista", categoriesJson: JSON.stringify(["Ortodontista"]), source: "manual", googleLocation: "accounts/1/locations/2" },
  });
  await db.creditBalance.create({ data: { accountId: account.id, balance } });
  return { accountId: account.id, profileId: profile.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("free suggestions", () => {
  it("come from the categories, the stored searches, the services and the tracked keywords", async () => {
    const { accountId, profileId } = await business();
    const location = "accounts/1/locations/2";
    await db.searchTermMonth.createMany({
      data: [
        { accountId, location, month: "2026-11", term: "implante dentario", impressions: 70, below: null },
        { accountId, location, month: "2026-10", term: "implante dentario", impressions: 30, below: null },
        { accountId, location, month: "2026-04", term: "very old term", impressions: 900, below: null },
        { accountId, location, month: "2026-11", term: "sorriso odonto", impressions: 400, below: null },
      ],
    });
    await db.offerList.create({ data: { accountId, services: [{ id: "s1", name: "Clareamento", description: "", price: "", photos: 0 }], products: [] } });
    await db.gridCampaign.create({ data: { accountId, profileId, keywordsJson: JSON.stringify(["dentista campinas"]), size: 5, frequency: "weekly", weekday: 1, hour: 9, nextAt: new Date() } });
    const view = await keywordSuggestions(accountId, profileId, ["ortodontista"]);
    assert.ok(view);
    assert.deepEqual(
      view.suggestions.map((s) => [s.keyword, s.source, s.searches]),
      [
        ["dentista", "category", null],
        ["implante dentario", "searchTerm", 100],
        ["clareamento", "service", null],
        ["dentista campinas", "tracked", null],
      ],
    );
  });

  it("answer null for a profile of another account", async () => {
    const { accountId } = await business();
    const other = await business();
    assert.equal(await keywordSuggestions(accountId, other.profileId), null);
  });
});

describe("AI ideas", () => {
  it("charge one AI draft, skip what is already suggested and answer the new ideas", async () => {
    const { accountId, profileId } = await business();
    const ai = model(() => ({ ok: true, text: "dentista\nimplante dentário campinas\ndentista 24 horas", inputTokens: 1, outputTokens: 1 }));
    const done = await keywordIdeas(accountId, profileId, "pt-BR", "ideas-one", [], ai.deps);
    assert.deepEqual(done, {
      ok: true,
      charged: 1,
      ideas: [
        { keyword: "implante dentário campinas", source: "ai", searches: null, below: null },
        { keyword: "dentista 24 horas", source: "ai", searches: null, below: null },
      ],
    });
    assert.equal(await balanceOf(accountId), 4);
    assert.match(ai.calls[0]!.user, /Already listed: .*dentista/);
    assert.deepEqual(await keywordIdeas(accountId, profileId, "pt-BR", "ideas-one", [], ai.deps), { ok: false, error: "repeat" });
  });

  it("return the credit when the model gives nothing usable", async () => {
    const { accountId, profileId } = await business();
    const ai = model(() => ({ ok: false, failure: "unavailable", detail: "down" }));
    assert.deepEqual(await keywordIdeas(accountId, profileId, "en", "ideas-fail", [], ai.deps), { ok: false, error: "ai" });
    assert.equal(await balanceOf(accountId), 5);
  });

  it("refuse without a balance or without AI, before calling the model", async () => {
    const broke = await business(0);
    const ai = model(() => ({ ok: true, text: "x y", inputTokens: 1, outputTokens: 1 }));
    assert.deepEqual(await keywordIdeas(broke.accountId, broke.profileId, "en", "ideas-broke", [], ai.deps), { ok: false, error: "balance" });
    assert.deepEqual(await keywordIdeas(broke.accountId, broke.profileId, "en", "ideas-off", [], { config: null, ask: ai.deps.ask }), { ok: false, error: "off" });
    assert.equal(ai.calls.length, 0);
  });
});

describe("search volume for suggestions", () => {
  it("is off and charges nothing when the data provider is not configured", async () => {
    const { accountId, profileId } = await business();
    assert.deepEqual(await suggestionVolumes(accountId, profileId, ["dentista"], "volume-off"), { ok: false, code: "off" });
    assert.equal(await balanceOf(accountId), 5);
  });
});
