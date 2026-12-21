import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const requestStub = new URL("../account-api/request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "site-crawl-"));
process.env.DATABASE_URL = `file:${path.join(directory, "crawl.db")}`;
process.env.APP_SECRET = "s".repeat(40);
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = (() => Promise.reject(new Error("The network is off in tests."))) as typeof fetch;

const { db } = await import("@/platform/db/db");
const store = await import("./store");
const { guardedUrl, CrawlBlocked } = await import("./fetcher");
const { crawlCsv } = await import("./csv");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

after(() => rmSync(directory, { recursive: true, force: true }));

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const privateLookup = async () => [{ address: "10.0.0.5", family: 4 }];

const SITE: Record<string, string> = {
  "https://bella.example/robots.txt": "User-agent: *\nDisallow: /admin",
  "https://bella.example/": `<html><head><title>Padaria Bella</title></head><body><h1>Padaria Bella</h1><p>Rua Augusta, 100</p><a href="/bolos">Bolos</a><a href="/admin">Admin</a><a href="tel:+551140001000">Call</a></body></html>`,
  "https://bella.example/bolos": `<html><head><title>Bolos</title><meta name="description" content="Bolos"></head><body><h1>Bolos</h1><a href="/sumiu">Gone</a></body></html>`,
};

function fetcher(calls: string[]) {
  return () => async (url: string) => {
    calls.push(url);
    const body = SITE[url];
    return { url, status: body === undefined ? 404 : 200, contentType: url.endsWith(".txt") ? "text/plain" : "text/html", body: body ?? "", ms: 3 };
  };
}

let serial = 0;

async function account(site: string | null = "bella.example") {
  serial += 1;
  const created = await db.account.create({ data: { name: `Crawl ${serial}` } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella", source: "manual", site, phone: "(11) 4000-1000", address: "Rua Augusta, 100", city: "São Paulo", favorite: true } });
  return { accountId: created.id, profileId: profile.id };
}

async function settle(accountId: string, id: string) {
  for (let i = 0; i < 100; i++) {
    const d = await store.crawlDetail(accountId, id);
    if (d && d.status !== "running") return d;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("crawl did not finish");
}

const deps = (calls: string[] = []) => ({ fetcher: fetcher(calls), lookup: publicLookup, speed: async () => null, profileExtras: async () => ({ hours: null, services: ["Bolos", "Tortas"], cities: ["São Paulo"] }) });

describe("site crawl: network guard", () => {
  it("only reaches public addresses on the same site, on the normal ports", async () => {
    const ok = await guardedUrl("https://bella.example/a", "https://bella.example/", publicLookup);
    assert.equal(ok.address, "93.184.216.34");
    const code = async (url: string, lookup = publicLookup) => {
      try {
        await guardedUrl(url, "https://bella.example/", lookup);
        return "ok";
      } catch (e) {
        return e instanceof CrawlBlocked ? e.reason : "other";
      }
    };
    assert.equal(await code("https://bella.example/", privateLookup), "private");
    assert.equal(await code("https://evil.example/"), "offsite");
    assert.equal(await code("https://bella.example:8080/"), "url");
    assert.equal(await code("http://127.0.0.1/"), "private");
    assert.equal(await code("https://www.bella.example/x"), "ok");
  });
});

describe("site crawl: runs, history and limits", () => {
  it("crawls in the background, stores the score, the issues and the pages, and exports them as CSV", async () => {
    const { accountId, profileId } = await account();
    const calls: string[] = [];
    const started = await store.startCrawl(accountId, 50, profileId, deps(calls));
    assert.ok(started.ok);
    const done = await settle(accountId, started.id);
    assert.equal(done.status, "done");
    assert.equal(done.pages, 3);
    assert.ok(!calls.includes("https://bella.example/admin"));
    assert.deepEqual(done.pageRows.map((p) => [p.url, p.status]), [
      ["https://bella.example/", 200],
      ["https://bella.example/bolos", 200],
      ["https://bella.example/sumiu", 404],
    ]);
    const codes = done.summary!.issues.map((i) => i.code);
    assert.ok(codes.includes("broken_page"));
    assert.ok(codes.includes("service_page_missing"));
    const csv = crawlCsv(done.summary!.issues, { header: ["Severity", "Issue", "Page", "Detail"], severity: { high: "High", medium: "Medium", low: "Low" }, issue: (c) => c, site: "Whole site" });
    assert.match(csv, /^\uFEFFSeverity,Issue,Page,Detail\r\nHigh,broken_page,https:\/\/bella\.example\/sumiu,/);
    assert.equal(done.diff, null);
  });

  it("refuses a second crawl while one runs, a site on a private address, and more than 10 a day", async () => {
    const { accountId, profileId } = await account();
    await db.siteCrawl.create({ data: { accountId, profileId, site: "https://bella.example", maxPages: 50 } });
    assert.deepEqual(await store.startCrawl(accountId, 50, profileId, deps()), { ok: false, code: "running" });
    await db.siteCrawl.updateMany({ where: { accountId }, data: { status: "done" } });
    assert.deepEqual(await store.startCrawl(accountId, 50, profileId, { ...deps(), lookup: privateLookup }), { ok: false, code: "site_address" });
    for (let i = 0; i < 9; i++) await db.siteCrawl.create({ data: { accountId, profileId, site: "https://bella.example", maxPages: 5, status: "done" } });
    assert.deepEqual(await store.startCrawl(accountId, 50, profileId, deps()), { ok: false, code: "daily_limit" });
    const bare = await account(null);
    assert.deepEqual(await store.startCrawl(bare.accountId, 50, bare.profileId, deps()), { ok: false, code: "no_site" });
  });

  it("compares a crawl with the one before", async () => {
    const { accountId, profileId } = await account();
    const first = await db.siteCrawl.create({ data: { accountId, profileId, site: "https://bella.example", maxPages: 5, status: "done", score: 70, summaryJson: JSON.stringify({ score: 70, issues: [{ code: "missing_h1", severity: "medium", url: "https://bella.example/x", detail: null }] }), createdAt: new Date(Date.now() - 3_600_000) } });
    const second = await db.siteCrawl.create({ data: { accountId, profileId, site: "https://bella.example", maxPages: 5, status: "done", score: 75, summaryJson: JSON.stringify({ score: 75, issues: [{ code: "broken_page", severity: "high", url: "https://bella.example/y", detail: "404" }] }) } });
    const detail = await store.crawlDetail(accountId, second.id);
    assert.equal(detail?.previousId, first.id);
    assert.deepEqual(detail?.diff?.added.map((i) => i.code), ["broken_page"]);
    assert.deepEqual(detail?.diff?.fixed.map((i) => i.code), ["missing_h1"]);
    assert.equal(detail?.diff?.scoreChange, 5);
    assert.equal(await store.crawlDetail("other", second.id), null);
  });
});

describe("site crawl: account API", () => {
  async function key(accountId: string) {
    const user = await db.user.create({ data: { accountId, name: "Ana", email: `crawl-${accountId}@example.com`, passwordHash: "x", role: "dono", emailNotifications: false } });
    return db.accountApiKey.create({ data: { accountId, name: "k", prefix: "omk_test", hash: `crawl-${accountId}`, scopes: ["read", "write"], createdById: user.id } });
  }

  it("lists crawls, reads one with its issues and exports the CSV", async () => {
    const { accountId, profileId } = await account();
    const k = await key(accountId);
    const row = await db.siteCrawl.create({ data: { accountId, profileId, site: "https://bella.example", maxPages: 5, status: "done", score: 75, pages: 2, issueCount: 1, summaryJson: JSON.stringify({ score: 75, pages: 2, htmlPages: 2, brokenPages: 0, robotsBlocked: 0, leftInQueue: 0, stoppedEarly: false, speed: null, issues: [{ code: "missing_h1", severity: "medium", url: "https://bella.example/x", detail: null }] }), pagesJson: "[]" } });
    const ctx = { accountId, key: k, locked: false };
    const listed = (await runAccountAction(ctx, actionByName("list_site_crawls")!, { profile_id: profileId })) as { crawls: Array<{ id: string; status: string }> };
    assert.deepEqual(listed.crawls.map((c) => [c.id, c.status]), [[row.id, "done"]]);
    const got = (await runAccountAction(ctx, actionByName("get_site_crawl")!, { id: row.id })) as { issues: Array<{ code: string; page: string | null }> };
    assert.deepEqual(got.issues.map((i) => [i.code, i.page]), [["missing_h1", "https://bella.example/x"]]);
    const csv = (await runAccountAction(ctx, actionByName("export_site_crawl_csv")!, { id: row.id })) as { csv: string };
    assert.match(csv.csv, /Missing H1 heading/);
    try {
      await runAccountAction(ctx, actionByName("get_site_crawl")!, { id: "nope" });
      assert.fail("should refuse");
    } catch (e) {
      assert.ok(e instanceof AccountApiError && e.status === 404);
    }
  });
});
