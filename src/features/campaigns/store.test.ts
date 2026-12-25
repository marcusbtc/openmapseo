import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "campaigns-"));
process.env.DATABASE_URL = `file:${path.join(directory, "campaigns.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { db } = await import("@/platform/db/db");
const { storeDeps } = await import("@/features/grid/store");
const { runGrid } = await import("@/features/grid/scan");
const { alertCampaignBalance } = await import("@/features/alerts/service");
const { adoptLegacySchedules, createCampaign, listCampaigns, setCampaignActive, updateCampaign } = await import("./store");
const { shiftCenter } = await import("@/features/grid/grid-center");
const { runCampaigns, queueCampaignNow } = await import("./scheduler");
const { runKey } = await import("./model");

type Deps = Parameters<typeof runCampaigns>[0];
type Request = Parameters<NonNullable<Deps>["runGrid"]>[0];

const SAVED = { billing: process.env.BILLING };
const CENTER = { latitude: -16.6769539, longitude: -49.2754011 };
const INFO = { status_code: 20000, tasks: [{ status_code: 20000, result: [{ items: [{ type: "google_business_info", title: "Padaria Teste", place_id: "PLX", cid: "999", latitude: CENTER.latitude, longitude: CENTER.longitude }] }] }] };
const answer = (rank: number) => ({ status_code: 20000, tasks: [{ id: "t", status_code: 20000, result: [{ items: [{ type: "maps_search", rank_group: rank, title: "Padaria Teste", cid: "999" }] }] }] });
const PAST = new Date(Date.now() - 60 * 60_000);

let serial = 0;

async function account(balance: number) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Campaigns ${serial}` } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Teste", city: "Goiânia", placeId: "PLX", cid: "999", source: "manual" } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profileId: profile.id };
}

async function balanceOf(accountId: string): Promise<number> {
  return (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
}

function fakeData(options: { delayMs?: number; fail?: string } = {}) {
  const calls: Request[] = [];
  const alerts: Array<{ accountId: string; needed: number; balance: number }> = [];
  const drops: string[][] = [];
  const deps: NonNullable<Deps> = {
    now: () => new Date(),
    clock: () => Date.now(),
    async runGrid(request) {
      calls.push(request);
      if (options.fail) return { ok: false, codigo: options.fail };
      const profile = await db.googleProfile.findUniqueOrThrow({ where: { id: request.profileId }, select: { id: true, name: true, city: true, placeId: true, cid: true } });
      const result = await runGrid(
        { accountId: request.accountId, alvo: profile, palavra: request.keyword, tamanho: request.size, chave: request.key, idioma: request.language, level: request.level, pins: request.pins ?? undefined, spacingKm: request.spacingKm, center: request.center ?? undefined },
        {
          ...storeDeps(request.accountId),
          credentials: () => true,
          chamar: async () => ({ ok: true, corpo: INFO, costMicroUsd: 0, erro: null }),
          queue: async (tasks: unknown[]) => {
            if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
            return tasks.map((_, i) => ({ ok: true, corpo: answer((i % 4) + 1), costMicroUsd: 0, erro: null }));
          },
        },
      );
      return result.ok ? { ok: true, id: result.id, charged: result.charged } : { ok: false, codigo: result.codigo };
    },
    async alertBalance(accountId, notice) {
      alerts.push({ accountId, needed: notice.needed, balance: notice.balance });
      await alertCampaignBalance(accountId, notice);
    },
    async alertDrops(_accountId, _profileId, readings) {
      drops.push(readings.map(({ keyword }) => keyword).sort());
    },
  };
  return { deps, calls, alerts, drops };
}

async function campaign(accountId: string, profileId: string, keywords: string[], extra: { level?: "standard" | "premium" | "ultra"; pins?: Array<[number, number]> | null; spacing?: 500 | 1000 | 2000 | 5000; size?: number; center?: { latitude: number; longitude: number } | null } = {}) {
  const saved = await createCampaign(
    accountId,
    profileId,
    {
      keywords,
      language: "pt",
      shape: { size: extra.size ?? 3, spacing: extra.spacing ?? 1000, pins: extra.pins ?? null, level: extra.level ?? "standard" },
      schedule: { frequency: "weekly", weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" },
      center: extra.center ?? null,
    },
    { runNow: true },
    PAST,
  );
  assert.ok(saved.ok);
  return saved.campaign;
}

before(() => {
  delete process.env.BILLING;
});

beforeEach(async () => {
  await db.gridCampaign.updateMany({ data: { active: false } });
});

after(async () => {
  if (SAVED.billing !== undefined) process.env.BILLING = SAVED.billing;
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("old grid schedules", () => {
  it("become one-keyword campaigns with their behaviour, once", async () => {
    const { accountId, profileId } = await account(0);
    const nextAt = new Date("2026-12-21T12:30:00Z");
    const weekly = await db.scheduledRun.create({ data: { accountId, profileId, type: "grade", frequency: "semanal", keyword: "padaria", size: 5, active: true, nextAt, lastAt: new Date("2026-12-14T12:30:00Z"), lastStatus: "ok" } });
    await db.scheduledRun.create({ data: { accountId, profileId, type: "grade", frequency: "mensal", keyword: "café", size: 7, active: false, nextAt } });
    const health = await db.scheduledRun.create({ data: { accountId, profileId, type: "saude", frequency: "semanal", active: true, nextAt } });

    assert.equal(await adoptLegacySchedules(accountId), 2);
    const campaigns = await listCampaigns(accountId, "every");
    assert.equal(campaigns.length, 2);
    const padaria = campaigns.find((c) => c.keywords[0] === "padaria")!;
    assert.deepEqual(padaria.keywords, ["padaria"]);
    assert.deepEqual([padaria.shape.size, padaria.shape.spacing, padaria.shape.level, padaria.shape.pins], [5, 1000, "standard", null]);
    assert.deepEqual([padaria.schedule.frequency, padaria.schedule.weekday, padaria.schedule.hour], ["weekly", 1, 9]);
    assert.equal(padaria.nextAt.toISOString(), nextAt.toISOString());
    assert.equal(padaria.active, true);
    assert.equal(padaria.status, "ok");
    const cafe = campaigns.find((c) => c.keywords[0] === "café")!;
    assert.deepEqual([cafe.schedule.frequency, cafe.active, cafe.shape.size], ["monthly", false, 7]);

    assert.equal(await adoptLegacySchedules(accountId), 0);
    assert.equal((await db.scheduledRun.findUniqueOrThrow({ where: { id: weekly.id } })).campaignId, padaria.id);
    assert.equal((await db.scheduledRun.findUniqueOrThrow({ where: { id: health.id } })).campaignId, null);
    await db.gridCampaign.delete({ where: { id: padaria.id } });
    assert.equal(await adoptLegacySchedules(accountId), 0);
    assert.equal(await db.scheduledRun.count({ where: { accountId } }), 3);
  });
});

describe("the campaign scheduler", () => {
  it("runs one grid per keyword with the stored shape, charges each grid once, and does not run them again", async () => {
    const { accountId, profileId } = await account(100);
    const pins: Array<[number, number]> = [[-1, 0], [0, -1], [0, 0], [0, 1], [1, 0]];
    const c = await campaign(accountId, profileId, ["padaria", "pão de queijo"], { level: "premium", pins, spacing: 2000 });
    assert.equal(c.cost.perRun, 20);
    const { deps, calls } = fakeData();
    const first = await runCampaigns(deps);
    assert.equal(first.slotsOpened, 1);
    assert.equal(first.done, 2);
    const readings = await db.gridReading.findMany({ where: { accountId }, orderBy: { keyword: "asc" } });
    assert.deepEqual(readings.map((r) => r.keyword), ["padaria", "pão de queijo"]);
    for (const reading of readings) {
      assert.equal(reading.level, "premium");
      assert.equal(reading.spacingMeters, 2000);
      assert.deepEqual(JSON.parse(reading.pinsJson!), pins);
      assert.equal(reading.total, 5);
      assert.equal(reading.credits, 10);
    }
    assert.equal(await balanceOf(accountId), 80);
    assert.equal(calls.length, 2);

    const second = await runCampaigns(deps);
    assert.equal(second.claimed, 0);
    assert.equal(calls.length, 2);
    assert.equal(await balanceOf(accountId), 80);
    const after = (await listCampaigns(accountId, "every"))[0]!;
    assert.ok(after.nextAt.getTime() > Date.now());
    assert.equal(after.status, "ok");
    assert.equal(after.summary?.credits, 20);
    assert.equal(after.summary?.grids, 2);
  });

  it("never charges twice when two cron calls overlap", async () => {
    const { accountId, profileId } = await account(50);
    await campaign(accountId, profileId, ["a", "b", "c"]);
    const { deps, calls } = fakeData({ delayMs: 40 });
    const [one, two] = await Promise.all([runCampaigns(deps), runCampaigns(deps)]);
    assert.equal(one.slotsOpened + two.slotsOpened, 1);
    assert.equal(one.claimed + two.claimed, 3);
    assert.equal(calls.length, 3);
    assert.equal(await db.gridReading.count({ where: { accountId } }), 3);
    assert.equal(await db.creditMovement.count({ where: { accountId, type: "gasto" } }), 3);
    assert.equal(await balanceOf(accountId), 50 - 9);
    const runs = await db.gridCampaignRun.findMany({ where: { accountId } });
    assert.deepEqual(runs.map((r) => [r.status, r.attempts]), runs.map(() => ["done", 1]));
  });

  it("compares every keyword of a run in one go, after its last grid", async () => {
    const { accountId, profileId } = await account(100);
    const c = await campaign(accountId, profileId, ["a", "b", "c"]);
    const { deps, drops } = fakeData();
    await runCampaigns(deps);
    assert.deepEqual(drops, []);
    assert.ok((await queueCampaignNow(accountId, c.id, new Date(Date.now() - 60_000))).ok);
    await runCampaigns(deps, { maxGrids: 2, concurrency: 1 });
    assert.deepEqual(drops, []);
    await runCampaigns(deps);
    assert.deepEqual(drops, [["a", "b", "c"]]);
  });

  it("works in batches and serves the accounts round robin", async () => {
    const big = await account(500);
    const small = await account(500);
    const other = await account(500);
    await campaign(big.accountId, big.profileId, ["k1", "k2", "k3", "k4", "k5", "k6"]);
    await campaign(small.accountId, small.profileId, ["s1"]);
    await campaign(other.accountId, other.profileId, ["o1"]);
    const { deps, calls } = fakeData();
    const first = await runCampaigns(deps, { maxGrids: 3, concurrency: 1 });
    assert.equal(first.claimed, 3);
    assert.equal(first.stoppedBy, "max");
    assert.deepEqual(new Set(calls.map((c) => c.accountId)), new Set([big.accountId, small.accountId, other.accountId]));
    const second = await runCampaigns(deps, { maxGrids: 3, concurrency: 2 });
    assert.equal(second.claimed, 3);
    const third = await runCampaigns(deps, { maxGrids: 3 });
    assert.equal(third.claimed, 2);
    assert.equal(third.stoppedBy, "empty");
    assert.equal(await db.gridReading.count({ where: { accountId: big.accountId } }), 6);
  });

  it("stops claiming new grids when the time budget is spent", async () => {
    const { accountId, profileId } = await account(100);
    await campaign(accountId, profileId, ["t1", "t2", "t3", "t4"]);
    const { deps } = fakeData();
    let tick = 0;
    const summary = await runCampaigns({ ...deps, clock: () => (tick += 30_000) }, { budgetMs: 50_000, concurrency: 1 });
    assert.equal(summary.stoppedBy, "budget");
    assert.ok(summary.claimed >= 1 && summary.claimed < 4, String(summary.claimed));
    assert.equal(await db.gridCampaignRun.count({ where: { accountId, status: "pending" } }), 4 - summary.claimed);
  });

  async function hourlyRunOf60Scans() {
    const { accountId, profileId } = await account(2_000);
    for (let index = 0; index < 6; index += 1) await campaign(accountId, profileId, Array.from({ length: 10 }, (_, keyword) => `hour ${index} ${keyword}`));
    const { deps } = fakeData();
    const [scanMs, atOnce] = [55_000, 4];
    let elapsed = 0;
    const { done, stoppedBy } = await runCampaigns({
      ...deps,
      clock: () => elapsed,
      runGrid: (request) => {
        elapsed += scanMs / atOnce;
        return deps.runGrid(request);
      },
    });
    await db.gridCampaign.updateMany({ where: { accountId }, data: { active: false } });
    return { done, stoppedBy };
  }

  it("finishes in one hourly run the scans of many campaigns that are due together", async () => {
    assert.deepEqual(await hourlyRunOf60Scans(), { done: 60, stoppedBy: "empty" });
  });

  it("stops early on Vercel, before the host ends the request", async () => {
    process.env.VERCEL = "1";
    try {
      assert.deepEqual(await hourlyRunOf60Scans(), { done: 4, stoppedBy: "budget" });
    } finally {
      delete process.env.VERCEL;
    }
  });

  it("skips the whole run with an alert when the balance does not cover it", async () => {
    const { accountId, profileId } = await account(4);
    const c = await campaign(accountId, profileId, ["x1", "x2"]);
    const { deps, calls, alerts } = fakeData();
    const summary = await runCampaigns(deps);
    assert.equal(summary.slotsSkipped, 1);
    assert.equal(summary.claimed, 0);
    assert.equal(calls.length, 0);
    assert.equal(await balanceOf(accountId), 4);
    assert.deepEqual(alerts, [{ accountId, needed: 6, balance: 4 }]);
    const stored = await db.profileAlert.findMany({ where: { accountId, type: "campaign_balance" } });
    assert.equal(stored.length, 1);
    assert.match(stored[0]!.title, /6/);
    const after = (await listCampaigns(accountId, "every")).find((item) => item.id === c.id)!;
    assert.equal(after.status, "balance");
    assert.ok(after.nextAt.getTime() > Date.now());
    assert.deepEqual((await db.gridCampaignRun.findMany({ where: { accountId } })).map((r) => r.status), ["skipped_balance", "skipped_balance"]);
  });

  it("counts grids already queued before opening another run on the same balance", async () => {
    const { accountId, profileId } = await account(6);
    await campaign(accountId, profileId, ["q1", "q2"]);
    await campaign(accountId, profileId, ["q3"]);
    const { deps } = fakeData();
    const summary = await runCampaigns(deps, { maxGrids: 0 });
    assert.equal(summary.slotsOpened, 1);
    assert.equal(summary.slotsSkipped, 1);
  });

  it("backs off on a data source error and stops the batch, charging nothing", async () => {
    const { accountId, profileId } = await account(100);
    await campaign(accountId, profileId, ["e1", "e2", "e3"]);
    const { deps, calls } = fakeData({ fail: "api" });
    const summary = await runCampaigns(deps, { concurrency: 1 });
    assert.equal(summary.stoppedBy, "source");
    assert.equal(summary.claimed, 1);
    assert.equal(calls.length, 1);
    const retried = await db.gridCampaignRun.findFirstOrThrow({ where: { accountId, attempts: 1 } });
    assert.equal(retried.status, "pending");
    assert.ok(retried.readyAt.getTime() > Date.now() + 10 * 60_000);
    assert.equal(await balanceOf(accountId), 100);
    const again = await runCampaigns(fakeData({ fail: "api" }).deps, { concurrency: 1 });
    assert.equal(again.claimed, 1);
    assert.equal(await db.gridCampaignRun.count({ where: { accountId, status: "pending", attempts: 0 } }), 1);
  });

  it("re-runs a run whose worker died with a new key and refunds the orphan charge", async () => {
    const { accountId, profileId } = await account(30);
    const c = await campaign(accountId, profileId, ["orphan"]);
    await runCampaigns(fakeData().deps, { maxGrids: 0 });
    const run = await db.gridCampaignRun.findFirstOrThrow({ where: { campaignId: c.id } });
    const reference = `grade:${profileId}:${runKey(run.id, 1)}`;
    await db.$transaction([
      db.gridCampaignRun.update({ where: { id: run.id }, data: { status: "running", attempts: 1, claimedAt: new Date(Date.now() - 60 * 60_000) } }),
      db.creditBalance.update({ where: { accountId }, data: { balance: 27 } }),
      db.creditMovement.create({ data: { accountId, type: "gasto", credits: -3, item: "gradePonto", reference, balanceAfter: 27 } }),
    ]);
    const summary = await runCampaigns(fakeData().deps);
    assert.equal(summary.done, 1);
    const done = await db.gridCampaignRun.findUniqueOrThrow({ where: { id: run.id } });
    assert.deepEqual([done.status, done.attempts], ["done", 2]);
    assert.equal(await balanceOf(accountId), 27);
    assert.equal(await db.creditMovement.count({ where: { accountId, reference: `reembolso:${reference}` } }), 1);
  });

  it("pause cancels queued grids, and resume waits for the next slot", async () => {
    const { accountId, profileId } = await account(100);
    const c = await campaign(accountId, profileId, ["p1", "p2"]);
    await runCampaigns(fakeData().deps, { maxGrids: 0 });
    assert.equal(await db.gridCampaignRun.count({ where: { campaignId: c.id, status: "pending" } }), 2);
    const paused = await setCampaignActive(accountId, c.id, false);
    assert.ok(paused.ok && !paused.campaign.active);
    assert.equal(await db.gridCampaignRun.count({ where: { campaignId: c.id, status: "cancelled" } }), 2);
    const { deps, calls } = fakeData();
    assert.equal((await runCampaigns(deps)).claimed, 0);
    assert.equal(calls.length, 0);
    const resumed = await setCampaignActive(accountId, c.id, true);
    assert.ok(resumed.ok && resumed.campaign.active && resumed.campaign.nextAt.getTime() > Date.now());
    assert.equal((await runCampaigns(deps)).claimed, 0);
    assert.equal(await balanceOf(accountId), 100);
  });

  it("run now refuses a run the balance does not cover and queues one it does", async () => {
    const { accountId, profileId } = await account(5);
    const c = await campaign(accountId, profileId, ["n1", "n2"]);
    await db.gridCampaign.update({ where: { id: c.id }, data: { nextAt: new Date(Date.now() + 86_400_000) } });
    assert.deepEqual(await queueCampaignNow(accountId, c.id, new Date()), { ok: false, codigo: "saldo", saldo: 5, pedido: 6 });
    assert.equal(await db.gridCampaignRun.count({ where: { campaignId: c.id } }), 0);
    await db.creditBalance.update({ where: { accountId }, data: { balance: 6 } });
    const queued = await queueCampaignNow(accountId, c.id, new Date());
    assert.ok(queued.ok);
    const summary = await runCampaigns(fakeData().deps, { campaignId: c.id });
    assert.equal(summary.done, 2);
    assert.equal(await balanceOf(accountId), 0);
  });
});

describe("a campaign with a moved centre", () => {
  it("stores the centre, runs every grid around it and shows it in the list", async () => {
    const { accountId, profileId } = await account(100);
    const moved = shiftCenter(CENTER, 2_000, 1_000);
    const c = await campaign(accountId, profileId, ["padaria"], { center: moved });
    assert.deepEqual(c.center, moved);
    const data = fakeData();
    const summary = await runCampaigns(data.deps, { campaignId: c.id });
    assert.equal(summary.done, 1);
    assert.deepEqual(data.calls[0]!.center, moved);
    const reading = await db.gridReading.findFirstOrThrow({ where: { accountId } });
    assert.deepEqual([reading.centerLatitude, reading.centerLongitude], [moved.latitude, moved.longitude]);
    assert.deepEqual((await listCampaigns(accountId, "every"))[0]!.center, moved);
  });

  it("refuses a centre more than 50 km from a business whose position is known, and null resets it", async () => {
    const { accountId, profileId } = await account(100);
    await db.googleProfile.update({ where: { id: profileId }, data: { latitude: CENTER.latitude, longitude: CENTER.longitude, positionSource: "exact" } });
    const input = {
      keywords: ["padaria"],
      language: "pt",
      shape: { size: 3, spacing: 1000 as const, pins: null, level: "standard" as const },
      schedule: { frequency: "weekly" as const, weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" },
    };
    const far = await createCampaign(accountId, profileId, { ...input, center: shiftCenter(CENTER, 0, 70_000) }, { runNow: false });
    assert.deepEqual(far, { ok: false, codigo: "center_too_far" });
    const near = await createCampaign(accountId, profileId, { ...input, center: shiftCenter(CENTER, 0, 10_000) }, { runNow: false });
    assert.ok(near.ok);
    const moved = await updateCampaign(accountId, near.campaign.id, { center: shiftCenter(CENTER, 80_000, 0) });
    assert.deepEqual(moved, { ok: false, codigo: "center_too_far" });
    const kept = await updateCampaign(accountId, near.campaign.id, { keywords: ["pão"] });
    assert.ok(kept.ok);
    assert.ok(kept.campaign.center);
    const reset = await updateCampaign(accountId, near.campaign.id, { center: null });
    assert.ok(reset.ok);
    assert.equal(reset.campaign.center, null);
  });

  it("keeps ARP, ATRP and SoLV of the last run, and fills them in for a summary saved before them", async () => {
    const { accountId, profileId } = await account(100);
    const c = await campaign(accountId, profileId, ["padaria"]);
    await runCampaigns(fakeData().deps, { campaignId: c.id });
    const listed = (await listCampaigns(accountId, "every"))[0]!;
    assert.deepEqual([listed.summary?.depth, listed.summary?.arp, listed.summary?.atrp, listed.summary?.solv], [20, 2.3, 2.3, 78]);
    const row = await db.gridCampaign.findUniqueOrThrow({ where: { id: c.id } });
    const old = JSON.parse(row.lastSummaryJson!) as Record<string, unknown>;
    for (const key of ["depth", "arp", "atrp", "solv"]) delete old[key];
    await db.gridCampaign.update({ where: { id: c.id }, data: { lastSummaryJson: JSON.stringify(old) } });
    const again = (await listCampaigns(accountId, "every"))[0]!;
    assert.deepEqual([again.summary?.arp, again.summary?.atrp, again.summary?.solv], [2.3, 2.3, 78]);
  });
});
