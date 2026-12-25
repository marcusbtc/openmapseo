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
const directory = mkdtempSync(path.join(tmpdir(), "insights-history-"));
process.env.DATABASE_URL = `file:${path.join(directory, "history.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { db } = await import("@/platform/db/db");
const { METRICAS: METRICS, PerformanceError } = await import("@/platform/google-business/performance-api");
const { historySince, readInsightsWithHistory, readLocationHistory, readStoredInsights, refreshLocation, syncLocation } = await import("./history-store");

type Client = Parameters<typeof syncLocation>[2];
type Series = Awaited<ReturnType<Client["daily"]>>;

const LOCATION = "accounts/1/locations/2";
const TODAY = new Date("2026-12-18T12:00:00Z");

function fakeClient(options: { firstDay?: string; lastDay?: string; terms?: (month: string) => Array<{ termo: string; valor: number | null; below: number | null }> } = {}) {
  const calls: Array<{ kind: "daily" | "terms"; from: string; to: string }> = [];
  const client: Client = {
    async daily(from, to) {
      calls.push({ kind: "daily", from, to });
      const s = Object.fromEntries(METRICS.map((m) => [m, new Map<string, number>()])) as Series;
      const first = options.firstDay && options.firstDay > from ? options.firstDay : from;
      for (let d = new Date(`${first}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(d.getTime() + 86_400_000)) {
        const day = d.toISOString().slice(0, 10);
        const reported = !options.lastDay || day <= options.lastDay;
        s.BUSINESS_IMPRESSIONS_MOBILE_MAPS.set(day, reported ? 10 : 0);
        s.CALL_CLICKS.set(day, reported ? 1 : 0);
      }
      return s;
    },
    async termos(from, to) {
      calls.push({ kind: "terms", from, to });
      return options.terms ? options.terms(from.slice(0, 7)) : [{ termo: `term ${from.slice(0, 7)}`, valor: 5, below: null }];
    },
  };
  return { client, calls };
}

async function account() {
  return (await db.account.create({ data: { name: "History" } })).id;
}

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("insights history sync", () => {
  it("backfills about 18 months of days the first time and only the last week after that", async () => {
    const accountId = await account();
    const first = fakeClient();
    const done = await syncLocation(accountId, LOCATION, first.client, TODAY, { maxMonths: 2 });
    const daily = first.calls.filter((c) => c.kind === "daily");
    assert.deepEqual(daily, [{ kind: "daily", from: "2025-06-26", to: "2026-12-17" }]);
    assert.equal(done.days, 540);
    assert.equal(await historySince(accountId, LOCATION), "2025-06-26");
    const again = fakeClient();
    await syncLocation(accountId, LOCATION, again.client, new Date("2026-12-20T12:00:00Z"), { maxMonths: 0 });
    assert.deepEqual(again.calls, [{ kind: "daily", from: "2026-12-10", to: "2026-12-19" }]);
  });

  it("reads one month of search terms per call, newest first, and never twice", async () => {
    const accountId = await account();
    const first = fakeClient();
    const done = await syncLocation(accountId, LOCATION, first.client, TODAY, { maxMonths: 3 });
    assert.deepEqual(first.calls.filter((c) => c.kind === "terms").map((c) => [c.from, c.to]), [["2026-11-01", "2026-11-30"], ["2026-10-01", "2026-10-31"], ["2026-09-01", "2026-09-30"]]);
    assert.equal(done.months, 3);
    const second = fakeClient();
    await syncLocation(accountId, LOCATION, second.client, TODAY, { maxMonths: 2 });
    assert.deepEqual(second.calls.filter((c) => c.kind === "terms").map((c) => c.from), ["2026-08-01", "2026-07-01"]);
  });

  it("waits a week after a month ends, and reads again a month that was read too early", async () => {
    const accountId = await account();
    await db.insightsMonth.create({ data: { accountId, location: LOCATION, month: "2026-11", terms: 0, fetchedAt: new Date("2026-12-01T06:00:00Z") } });
    const early = fakeClient();
    await syncLocation(accountId, LOCATION, early.client, new Date("2026-12-04T12:00:00Z"), { maxMonths: 1 });
    assert.deepEqual(early.calls.filter((c) => c.kind === "terms").map((c) => c.from), ["2026-10-01"]);
    const settled = fakeClient();
    await syncLocation(accountId, LOCATION, settled.client, new Date("2026-12-08T12:00:00Z"), { maxMonths: 1 });
    assert.deepEqual(settled.calls.filter((c) => c.kind === "terms").map((c) => c.from), ["2026-11-01"]);
    assert.equal(await db.searchTermMonth.count({ where: { accountId, month: "2026-11" } }), 1);
  });

  it("keeps each account's history apart", async () => {
    const one = await account();
    const two = await account();
    await syncLocation(one, LOCATION, fakeClient().client, TODAY, { maxMonths: 1 });
    assert.equal(await historySince(two, LOCATION), null);
    assert.equal((await readLocationHistory(two, LOCATION, 3, TODAY)).months.length, 0);
  });
});

describe("insights with stored history", () => {
  it("adds stored days Google no longer has, says where the history starts and lists rising and falling terms", async () => {
    const accountId = await account();
    await db.insightsDay.create({ data: { accountId, location: LOCATION, day: "2025-06-21", mapsMobile: 1000, calls: 7 } });
    const terms = (month: string) => (month >= "2026-09" ? [{ termo: "croissant", valor: 50, below: null }, { term: "bread", value: 5, below: null }] : [{ term: "bread", value: 40, below: null }]);
    const { client } = fakeClient({ terms });
    const result = await readInsightsWithHistory(accountId, LOCATION, client, 545, TODAY);
    assert.equal(result.days, 545);
    assert.equal(result.history.since, "2025-06-21");
    assert.equal(result.history.from, "2025-06-21");
    assert.equal(result.history.complete, true);
    assert.equal(result.history.previousComplete, false);
    assert.equal(result.current.mapsCelular, 540 * 10 + 1000);
    assert.equal(result.trends.ready, true);
    assert.deepEqual(result.trends.rising.map((r) => [r.term, r.change]), [["croissant", 150]]);
    assert.deepEqual(result.trends.falling.map((r) => [r.term, r.change]), [["bread", -105]]);
  });

  it("compares two full periods when Google has not reported the last days yet", async () => {
    const accountId = await account();
    const { client } = fakeClient({ lastDay: "2026-12-14" });
    const result = await readInsightsWithHistory(accountId, LOCATION, client, 30, TODAY);
    assert.deepEqual([result.start, result.end], ["2026-11-15", "2026-12-14"]);
    assert.equal(result.current.mapsCelular, 300);
    assert.equal(result.previous.mapsCelular, 300);
  });

  it("still answers from what it has when the search term months cannot be read", async () => {
    const accountId = await account();
    const { client } = fakeClient();
    const failing: Client = { daily: client.daily, termos: async (from, to) => (from.slice(0, 7) === to.slice(0, 7) ? Promise.reject(new PerformanceError("indisponivel")) : []) };
    const result = await readInsightsWithHistory(accountId, LOCATION, failing, 30, TODAY);
    assert.equal(result.trends.ready, false);
    assert.equal(result.history.since, "2025-06-26");
  });
});

describe("stored insights", () => {
  const nobody = () => false;

  it("has nothing to show before the first update", async () => {
    assert.equal(await readStoredInsights(await account(), LOCATION, 30, nobody), null);
  });

  it("reads every missing month and the open ones when asked, then only the open ones", async () => {
    const accountId = await account();
    const first = fakeClient();
    await refreshLocation(accountId, LOCATION, first.client, TODAY);
    const months = first.calls.filter((c) => c.kind === "terms").map((c) => c.from.slice(0, 7));
    assert.equal(months.length, 19);
    assert.deepEqual([months[0], months.at(-1)], ["2026-12", "2025-06"]);
    const early = fakeClient();
    await refreshLocation(accountId, LOCATION, early.client, new Date("2027-01-03T12:00:00Z"));
    assert.deepEqual(early.calls.map((c) => [c.kind, c.from]), [["terms", "2027-01-01"], ["terms", "2026-12-01"], ["daily", "2026-12-10"]]);
  });

  it("adds up the months of the period and leaves out terms of another business", async () => {
    const accountId = await account();
    const terms = (month: string) => [
      { termo: "bread", valor: month === "2026-12" ? 20 : 30, below: null },
      { term: "every voice", value: 900, below: null },
      { termo: "cake", valor: null, below: 15 },
    ];
    await refreshLocation(accountId, LOCATION, fakeClient({ terms }).client, new Date());
    await db.searchTermMonth.updateMany({ where: { accountId, term: "bread" }, data: { impressions: 25 } });
    const result = await readStoredInsights(accountId, LOCATION, 30, (term) => term === "every voice");
    assert.ok(result);
    const read = result.termMonths.from === result.termMonths.until ? 1 : 2;
    assert.deepEqual(result.terms, [{ termo: "bread", valor: 25 * read, below: null }, { termo: "cake", valor: null, below: 15 * read }]);
    assert.deepEqual(result.otherBusinessTerms.map((t) => t.termo), ["every voice"]);
    assert.equal(result.current.mapsCelular, 300);
    assert.equal([...result.trends.rising, ...result.trends.falling].some((t) => t.term === "every voice"), false);
  });

  it("ends the period at the last update, not today", async () => {
    const accountId = await account();
    await refreshLocation(accountId, LOCATION, fakeClient().client, TODAY);
    await db.insightsDay.updateMany({ where: { accountId }, data: { updatedAt: TODAY } });
    const result = await readStoredInsights(accountId, LOCATION, 30, nobody);
    assert.equal(result?.end, "2026-12-17");
    assert.equal(result?.updatedAt, TODAY.toISOString());
  });
});
