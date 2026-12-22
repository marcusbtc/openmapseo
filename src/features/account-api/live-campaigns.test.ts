import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { call, context, db, failureOf, mainProfileId, retryKey, secondProfileId, type Json } from "./live-test-account";

describe("set_tracking_schedule idempotency_key", () => {
  it("returns the first answer for a repeated key and does not turn the schedule on again", async () => {
    const input = { kind: "health", frequency: "weekly", idempotency_key: retryKey("live-test-tracking-1") };
    const first = await call("set_tracking_schedule", input);
    const firstRun = await db.scheduledRun.findFirstOrThrow({ where: { accountId: context.accountId, profileId: mainProfileId, type: "saude" } });
    assert.equal(firstRun.active, true);
    await call("set_tracking_schedule", { kind: "health", frequency: "off" });
    const second = await call("set_tracking_schedule", input);
    assert.deepEqual(second, first);
    const after = await db.scheduledRun.findFirstOrThrow({ where: { id: firstRun.id } });
    assert.equal(after.active, false);
    assert.equal(await db.apiIdempotency.count({ where: { accountId: context.accountId, action: "set_tracking_schedule", key: retryKey("live-test-tracking-1") } }), 1);
  });

  it("a failed call leaves the key free for a retry", async () => {
    const failed = await failureOf(call("set_tracking_schedule", { kind: "grid", frequency: "weekly", idempotency_key: retryKey("live-test-tracking-2") }));
    assert.deepEqual([failed.status, failed.code], [400, "invalid_params"]);
    assert.equal(await db.apiIdempotency.count({ where: { key: "live-test-tracking-2" } }), 0);
  });
});

describe("campaign actions", () => {
  async function setBalance(balance: number) {
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, update: { balance }, create: { accountId: context.accountId, balance } });
  }

  it("create, list, update, pause, resume, run now and delete a campaign, with prices from the grid cost", async () => {
    const { gridCost } = await import("@/features/grid/model");
    const original = (await call("get_credits")).balance as number;
    try {
      const pins = [[-1, 0], [0, -1], [0, 0], [0, 1], [1, 0]];
      const created = await call("create_campaign", { keywords: ["bakery", "sourdough"], level: "premium", pins, spacing_km: 2, frequency: "biweekly", weekday: "friday", hour: 7, first_run: "next_slot", idempotency_key: retryKey("live-campaign-1") });
      assert.deepEqual(created.keywords, ["bakery", "sourdough"]);
      assert.deepEqual([created.level, created.spacingKm, created.frequency, created.weekday, created.hour, created.active], ["premium", 2, "biweekly", "friday", 7, true]);
      assert.deepEqual(created.pins, pins);
      assert.equal(created.creditsPerRun, 2 * gridCost("premium", 5));
      assert.ok(Date.parse(created.nextAt as string) > Date.now());
      assert.deepEqual(await call("create_campaign", { keywords: ["bakery", "sourdough"], level: "premium", pins, spacing_km: 2, frequency: "biweekly", weekday: "friday", hour: 7, first_run: "next_slot", idempotency_key: retryKey("live-campaign-1") }), created);
      const id = created.id as string;

      const listed = (await call("list_campaigns")).campaigns as Array<{ id: string }>;
      assert.ok(listed.some((item) => item.id === id));
      assert.equal(((await call("list_campaigns", { profile_id: secondProfileId })).campaigns as unknown[]).length, 0);

      const updated = await call("update_campaign", { id, keywords: ["bakery", "sourdough", "croissant"], level: "standard", size: 3 });
      assert.equal(updated.creditsPerRun, 3 * gridCost("standard", 9));
      assert.equal(updated.pins, null);
      assert.equal(updated.spacingKm, 2);
      const invalid = await failureOf(call("update_campaign", { id, keywords: Array.from({ length: 21 }, (_, i) => `k${i}`) }));
      assert.equal(invalid.status, 400);

      assert.equal((await call("pause_campaign", { id })).active, false);
      const pausedRun = await failureOf(call("run_campaign_now", { id }));
      assert.deepEqual([pausedRun.status, pausedRun.code], [409, "paused"]);
      assert.equal((await call("resume_campaign", { id })).active, true);

      await setBalance(updated.creditsPerRun as number - 1);
      const short = await failureOf(call("run_campaign_now", { id }));
      assert.deepEqual([short.status, short.code], [402, "insufficient_credits"]);
      await setBalance(100);
      const ran = await call("run_campaign_now", { id });
      const runs = ran.runs as Array<{ keyword: string; status: string; credits: number }>;
      assert.deepEqual(runs.map((run) => run.keyword).sort(), ["bakery", "croissant", "sourdough"]);
      assert.ok(runs.every((run) => run.status === "pending" && run.credits === 0), JSON.stringify(runs));
      assert.equal((await call("get_credits")).balance, 100);

      assert.deepEqual(await call("delete_campaign", { id }), { id, deleted: true });
      assert.ok(!((await call("list_campaigns")).campaigns as Array<{ id: string }>).some((item) => item.id === id));
      assert.equal((await failureOf(call("pause_campaign", { id }))).status, 404);
    } finally {
      await setBalance(original);
    }
  });

  it("set_tracking_schedule kind grid keeps working as a one-keyword campaign", async () => {
    const saved = await call("set_tracking_schedule", { kind: "grid", keyword: "rye bread", size: 5, frequency: "weekly", profile_id: secondProfileId });
    const schedules = saved.schedules as Array<{ id: string; kind: string; keyword: string; size: number; active: boolean; frequency: string }>;
    const entry = schedules.find((item) => item.keyword === "rye bread");
    assert.ok(entry);
    assert.deepEqual([entry.kind, entry.size, entry.active, entry.frequency], ["grid", 5, true, "weekly"]);
    const campaign = ((await call("list_campaigns", { profile_id: secondProfileId })).campaigns as Array<{ id: string; keywords: string[]; level: string; spacingKm: number }>).find((item) => item.id === entry.id);
    assert.ok(campaign);
    assert.deepEqual([campaign.keywords, campaign.level, campaign.spacingKm], [["rye bread"], "standard", 1]);
    const listed = (await call("list_tracking_schedules", { profile_id: secondProfileId })).schedules as Array<{ id: string }>;
    assert.ok(listed.some((item) => item.id === entry.id));
    await call("set_tracking_schedule", { kind: "grid", keyword: "rye bread", frequency: "off", profile_id: secondProfileId });
    assert.equal((await db.gridCampaign.findUniqueOrThrow({ where: { id: entry.id } })).active, false);
    await call("delete_campaign", { id: entry.id });
  });
});

describe("grid centre and named metrics", () => {
  const BUSINESS = { latitude: 30.2672, longitude: -97.7431 };
  let profileId = "";
  let gridId = "";

  before(async () => {
    const { gridPoints, gridSize } = await import("@/features/grid/model");
    const { shiftCenter } = await import("@/features/grid/grid-center");
    profileId = (await db.googleProfile.create({ data: { accountId: context.accountId, name: "Centre bakery", city: "Austin", source: "manual", latitude: BUSINESS.latitude, longitude: BUSINESS.longitude, positionSource: "exact" } })).id;
    const moved = shiftCenter(BUSINESS, 3_000, 0);
    const ranks = [1, 2, null, 4, 3, null, 8, null, 12];
    const points = gridPoints(moved, gridSize(3)!).map((point, i) => ({ ...point, rank: ranks[i] ?? null }));
    gridId = (
      await db.gridReading.create({
        data: {
          accountId: context.accountId,
          profileId,
          reference: "grade:centre-metrics",
          keyword: "bread",
          size: 3,
          source: "real",
          latitude: BUSINESS.latitude,
          longitude: BUSINESS.longitude,
          centerLatitude: moved.latitude,
          centerLongitude: moved.longitude,
          pointsJson: JSON.stringify(points),
          average: 9.9,
          nearAverage: 9.9,
          inTop3: 3,
          inTop20: 6,
          total: 9,
        },
      })
    ).id;
  });

  it("get_grid and list_grids answer ARP, ATRP and SoLV computed from the stored pins, with the depth", async () => {
    const one = await call("get_grid", { id: gridId });
    assert.deepEqual([one.depth, one.arp, one.atrp, one.solv], [20, 5, 10.33, 33]);
    assert.deepEqual(one.center, BUSINESS);
    assert.ok(one.gridCenter);
    const listed = ((await call("list_grids", { profile_id: profileId })).grids as Json[]).find((grid) => grid.id === gridId)!;
    assert.deepEqual([listed.depth, listed.arp, listed.atrp, listed.solv], [20, 5, 10.33, 33]);
    assert.ok(listed.gridCenter);
  });

  it("run_grid refuses a centre that is not a coordinate, and one more than 50 km from the business, charging nothing", async () => {
    const balance = (await call("get_credits")).balance;
    const malformed = await failureOf(call("run_grid", { keyword: "bread", profile_id: profileId, center: { latitude: 120, longitude: 0 }, idempotency_key: retryKey("centre-bad") }));
    assert.deepEqual([malformed.status, malformed.code], [400, "invalid_params"]);
    const far = await failureOf(call("run_grid", { keyword: "bread", profile_id: profileId, center: { latitude: BUSINESS.latitude + 1, longitude: BUSINESS.longitude }, idempotency_key: retryKey("centre-far") }));
    assert.deepEqual([far.status, far.code], [422, "center_too_far"]);
    assert.match(far.message, /50 km/);
    assert.equal((await call("get_credits")).balance, balance);
  });

  it("create_campaign keeps a centre near the business, refuses a far one, and update_campaign resets it with null", async () => {
    const far = await failureOf(call("create_campaign", { keywords: ["bread"], profile_id: profileId, center: { latitude: BUSINESS.latitude, longitude: BUSINESS.longitude + 2 }, first_run: "next_slot", idempotency_key: retryKey("centre-campaign-far") }));
    assert.deepEqual([far.status, far.code], [422, "center_too_far"]);
    const near = { latitude: BUSINESS.latitude + 0.05, longitude: BUSINESS.longitude };
    const created = await call("create_campaign", { keywords: ["bread"], profile_id: profileId, center: near, first_run: "next_slot", idempotency_key: retryKey("centre-campaign-near") });
    assert.deepEqual(created.center, near);
    const reset = await call("update_campaign", { id: created.id, center: null });
    assert.equal(reset.center, null);
    await call("delete_campaign", { id: created.id });
  });
});
