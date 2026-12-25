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
const directory = mkdtempSync(path.join(tmpdir(), "data-feed-"));
process.env.DATABASE_URL = `file:${path.join(directory, "feed.db")}`;
process.env.APP_SECRET = "s".repeat(40);
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = (() => Promise.reject(new Error("The network is off in tests."))) as typeof fetch;

const { db } = await import("@/platform/db/db");
const token = await import("./token");
const { answerFeed, FEED_IP_PER_HOUR, FEED_PER_HOUR } = await import("./serve");
const { feedRows } = await import("./tables");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");

after(() => rmSync(directory, { recursive: true, force: true }));

let serial = 0;

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Feed ${serial}` } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella", source: "google_empresa", googleLocation: "accounts/1/locations/22", favorite: true } });
  return { accountId: created.id, profileId: profile.id };
}

const get = (path: string, ip = "203.0.113.9") => new Request(`http://localhost/api/feed/${path}`, { headers: { "cf-connecting-ip": ip } });

describe("data feed: token", () => {
  it("creates a token shown once, rotates it and revokes it", async () => {
    const { accountId } = await account();
    const first = await token.createFeedToken(accountId);
    assert.match(first.token, /^omf_[A-Za-z0-9_-]{40,}$/);
    assert.equal(first.rotated, false);
    assert.equal((await token.feedAccount(first.token))?.accountId, accountId);
    const stored = await db.dataFeedToken.findFirstOrThrow({ where: { accountId } });
    assert.notEqual(stored.hash, first.token);
    const second = await token.createFeedToken(accountId);
    assert.equal(second.rotated, true);
    assert.equal(await token.feedAccount(first.token), null);
    assert.equal((await token.feedStatus(accountId)).active?.prefix, second.prefix);
    assert.equal(await token.revokeFeedToken(accountId), true);
    assert.equal(await token.feedAccount(second.token), null);
    assert.equal((await token.feedStatus(accountId)).active, null);
  });
});

describe("data feed: links", () => {
  it("answers CSV and JSON for a good token, 401 for a bad or revoked one and 404 for an unknown table", async () => {
    const { accountId, profileId } = await account();
    await db.creditMovement.create({ data: { accountId, type: "recarga", credits: 350, item: "recarga", reference: `r-${accountId}`, balanceAfter: 350 } });
    await db.healthReading.create({ data: { accountId, profileId, reference: `h-${accountId}`, score: 72, missing: 3, partial: 1, profileJson: "{}" } });
    const { token: value } = await token.createFeedToken(accountId);
    const csv = await answerFeed(get(`credits.csv?token=${value}`), "credits.csv");
    assert.equal(csv.status, 200);
    assert.equal(csv.headers.get("content-type"), "text/csv; charset=utf-8");
    assert.equal(csv.headers.get("x-robots-tag"), "noindex, nofollow");
    const text = await csv.text();
    assert.match(text, /^date,created_at,type,item,credits,balance_after\r\n\d{4}-\d{2}-\d{2},[^,]+,top_up,creditPack,350,350\r\n$/);
    const json = await answerFeed(get(`health.json?token=${value}`), "health.json");
    const body = (await json.json()) as { table: string; rows: Array<Record<string, unknown>> };
    assert.equal(body.table, "health");
    assert.deepEqual([body.rows[0]?.profile, body.rows[0]?.score, body.rows[0]?.missing_items], ["Padaria Bella", 72, 3]);
    const bearer = await answerFeed(new Request("http://localhost/api/feed/health.csv", { headers: { authorization: `Bearer ${value}` } }), "health.csv");
    assert.equal(bearer.status, 200);
    assert.equal((await answerFeed(get("credits.csv?token=omf_wrongwrongwrongwrongwrongwrongwrong"), "credits.csv")).status, 401);
    assert.equal((await answerFeed(get("credits.csv"), "credits.csv")).status, 401);
    assert.equal((await answerFeed(get(`secrets.csv?token=${value}`), "secrets.csv")).status, 404);
    await token.revokeFeedToken(accountId);
    assert.equal((await answerFeed(get(`credits.csv?token=${value}`), "credits.csv")).status, 401);
  });

  it("limits each token per hour", async () => {
    const { accountId } = await account();
    const { token: value } = await token.createFeedToken(accountId);
    let last = 0;
    for (let i = 0; i <= FEED_PER_HOUR; i++) last = (await answerFeed(get(`credits.csv?token=${value}`, `198.51.100.${i % 200}`), "credits.csv")).status;
    assert.equal(last, 429);
  });

  it("limits each visitor per hour by the address that the proxy saw", async () => {
    const through = async (chain: string) => answerFeed(new Request("http://localhost/api/feed/credits.csv", { headers: { "x-forwarded-for": chain } }), "credits.csv");
    for (let i = 0; i < FEED_IP_PER_HOUR; i++) assert.equal((await through(`198.18.${i >> 8}.${i & 255}, 203.0.113.70`)).status, 401);
    const limited = await through("198.18.9.9, 203.0.113.70");
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
    assert.equal((await through("203.0.113.70, 203.0.113.71")).status, 401);
  });
});

describe("data feed: tables", () => {
  it("writes ARP, ATRP and SoLV per grid run and keyword", async () => {
    const { accountId, profileId } = await account();
    const points = [1, 2, 3, 5, null, 8, 25, 1, 2].map((rank, i) => ({ row: Math.floor(i / 3), column: i % 3, latitude: -23.5 + i / 100, longitude: -46.6, rank }));
    await db.gridReading.create({ data: { accountId, profileId, reference: `g-${accountId}`, keyword: "padaria", size: 3, level: "standard", source: "real", pointsJson: JSON.stringify(points), average: 3, nearAverage: 2, inTop3: 5, inTop20: 7, total: 9, credits: 3 } });
    const rows = await feedRows(accountId, "grids");
    const at = (c: string) => rows.columns.indexOf(c);
    const row = rows.rows[0]!;
    assert.equal(row[at("keyword")], "padaria");
    assert.equal(row[at("points")], 9);
    assert.equal(row[at("in_top3")], 5);
    assert.equal(typeof row[at("arp")], "number");
    assert.equal(typeof row[at("atrp")], "number");
    assert.equal(row[at("solv_percent")], 56);
  });

  it("counts reviews and their average per profile and day, with running totals", async () => {
    const { accountId } = await account();
    const review = (n: number, stars: number, when: string) => ({ accountId, location: "accounts/1/locations/22", reviewName: `r-${accountId}-${n}`, author: "Ana", stars, text: "", reviewedAt: new Date(when), syncedAt: new Date() });
    await db.profileReview.createMany({ data: [review(1, 5, "2026-12-01T10:00:00Z"), review(2, 3, "2026-12-01T18:00:00Z"), review(3, 4, "2026-12-02T09:00:00Z")] });
    const rows = await feedRows(accountId, "reviews-daily");
    assert.deepEqual(rows.columns, ["date", "profile_id", "profile", "new_reviews", "average_rating_that_day", "replied", "reviews_to_date", "average_rating_to_date"]);
    assert.deepEqual(rows.rows.map((r) => [r[0], r[2], r[3], r[4], r[6], r[7]]), [
      ["2026-12-01", "Padaria Bella", 2, 4, 2, 4],
      ["2026-12-02", "Padaria Bella", 1, 4, 3, 4],
    ]);
  });

  it("answers the feed status and a table through the account API without the token", async () => {
    const { accountId } = await account();
    await token.createFeedToken(accountId);
    const user = await db.user.create({ data: { accountId, name: "Ana", email: `feed-${accountId}@example.com`, passwordHash: "x", role: "dono", emailNotifications: false } });
    const key = await db.accountApiKey.create({ data: { accountId, name: "k", prefix: "omk_test", hash: `feed-${accountId}`, scopes: ["read", "write"], createdById: user.id } });
    const ctx = { accountId, key, locked: false };
    const status = (await runAccountAction(ctx, actionByName("get_data_feed")!, {})) as { active: boolean; tables: Array<{ csv: string }> };
    assert.equal(status.active, true);
    assert.ok(status.tables.every((t) => t.csv.endsWith("?token=TOKEN")));
    const table = (await runAccountAction(ctx, actionByName("get_data_feed_table")!, { table: "credits" })) as { columns: string[] };
    assert.equal(table.columns[0], "date");
    const revoked = (await runAccountAction(ctx, actionByName("revoke_data_feed_token")!, {})) as { revoked: boolean };
    assert.equal(revoked.revoked, true);
  });
});
