import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "keyword-volume-"));
process.env.DATABASE_URL = `file:${path.join(directory, "volume.db")}`;
process.env.DATAFORSEO_LOGIN = "login";
process.env.DATAFORSEO_PASSWORD = "password";
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { moreKeywordsCredits, readKeywordVolumes, researchKeywords, researchRelated, storedResearch } = await import("./store");
const { cityOf } = await import("./types");

const realFetch = globalThis.fetch;

after(async () => {
  globalThis.fetch = realFetch;
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("keyword volume read with one idempotency key", () => {
  it("leaves the key of a read whose provider failed free, so the retry with the same key is charged and refunded again", async () => {
    globalThis.fetch = async () => new Response("down", { status: 500 });
    const account = await db.account.create({ data: { name: "Volume retry" } });
    await db.creditBalance.create({ data: { accountId: account.id, balance: 1000 } });
    const city = cityOf("Austin");
    assert.ok(city);
    const first = await readKeywordVolumes(account.id, city, ["dentist austin"], "volume-retry-key").catch(() => null);
    const retry = await readKeywordVolumes(account.id, city, ["dentist austin"], "volume-retry-key").catch(() => null);
    assert.notDeepEqual(first, { ok: false, code: "repeat" });
    assert.notDeepEqual(retry, { ok: false, code: "repeat" });
    const debits = await db.creditMovement.count({ where: { accountId: account.id, type: "gasto" } });
    assert.equal(debits, 2);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId: account.id } })).balance, 1000);
  });
});

describe("related keywords of a search", () => {
  const PRICE = moreKeywordsCredits();
  const START = 1000;
  const search = (product: string) => ({ product, country: "US", synonyms: [] });

  function googleAds(newKeywords: number, calls: string[]): typeof fetch {
    return async (address, init) => {
      const url = String(address);
      calls.push(url.includes("keywords_for_keywords") ? "ideas" : "volume");
      const [task] = JSON.parse(String(init?.body)) as [{ keywords: string[] }];
      const found = url.includes("keywords_for_keywords") && calls.length > 2 ? Array.from({ length: newKeywords }, (_, i) => `${task.keywords[0]} number ${i}`) : task.keywords;
      const result = found.map((keyword) => ({ keyword, search_volume: 100, competition: "LOW", cpc: 1, monthly_searches: null }));
      return Response.json({ status_code: 20000, cost: 0, tasks: [{ id: "task", status_code: 20000, cost: 0, result }] });
    };
  }

  async function accountWith(balance: number): Promise<string> {
    const account = await db.account.create({ data: { name: "Related" } });
    await db.creditBalance.create({ data: { accountId: account.id, balance } });
    return account.id;
  }

  const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

  it("needs the normal search first, and spends nothing without it", async () => {
    const calls: string[] = [];
    globalThis.fetch = googleAds(50, calls);
    const accountId = await accountWith(START);
    assert.deepEqual(await researchRelated(accountId, search("tents")), { ok: false, code: "base" });
    assert.deepEqual([calls.length, await balanceOf(accountId)], [0, START]);
  });

  it("charges once, keeps the result with the search and costs more than the search itself", async () => {
    const calls: string[] = [];
    globalThis.fetch = googleAds(50, calls);
    const accountId = await accountWith(START);
    const base = await researchKeywords(accountId, search("backpacks"));
    assert.ok(base.tipo === "real" && PRICE > base.charged);
    const more = await researchRelated(accountId, search("backpacks"));
    assert.ok(more.ok);
    assert.deepEqual([more.charged, more.related.refunded], [PRICE, false]);
    assert.ok(more.related.terms.length >= 50);
    const callsMade = calls.length;
    const again = await researchRelated(accountId, search("backpacks"));
    assert.equal(again.ok && again.charged, 0);
    assert.equal(calls.length, callsMade);
    assert.equal(await balanceOf(accountId), START - base.charged - PRICE);
    const stored = storedResearch(search("backpacks"));
    assert.equal(stored?.tipo === "real" && stored.related?.terms.length, more.related.terms.length);
  });

  it("gives the credits back when fewer than 20 new keywords come, and still shows them", async () => {
    globalThis.fetch = googleAds(5, []);
    const accountId = await accountWith(START);
    const base = await researchKeywords(accountId, search("kettles"));
    const more = await researchRelated(accountId, search("kettles"));
    assert.ok(more.ok && base.tipo === "real");
    assert.deepEqual([more.charged, more.related.refunded], [0, true]);
    assert.ok(more.related.terms.length > 0);
    assert.equal(await balanceOf(accountId), START - base.charged);
  });

  it("gives the credits back when a read fails, and keeps the first result", async () => {
    globalThis.fetch = googleAds(50, []);
    const accountId = await accountWith(START);
    const base = await researchKeywords(accountId, search("lamps"));
    globalThis.fetch = async () => new Response("down", { status: 500 });
    assert.deepEqual(await researchRelated(accountId, search("lamps")), { ok: false, code: "provider" });
    assert.ok(base.tipo === "real");
    assert.equal(await balanceOf(accountId), START - base.charged);
    assert.equal(storedResearch(search("lamps"))?.tipo, "real");
  });

  it("is refused without enough credits, before any read", async () => {
    const calls: string[] = [];
    globalThis.fetch = googleAds(50, calls);
    const accountId = await accountWith(PRICE);
    const base = await researchKeywords(accountId, search("mugs"));
    assert.ok(base.tipo === "real" && base.charged > 0);
    const before = calls.length;
    assert.deepEqual(await researchRelated(accountId, search("mugs")), { ok: false, code: "balance", balance: PRICE - base.charged });
    assert.equal(calls.length, before);
  });
});
