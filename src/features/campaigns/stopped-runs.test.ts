import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { createCampaign, setCampaignActive } = await import("./store");
const { runCampaigns } = await import("./scheduler");

type Deps = NonNullable<Parameters<typeof runCampaigns>[0]>;

const HOUR = 3_600_000;
const START = new Date("2027-02-01T12:00:00Z");
const hours = (n: number) => new Date(START.getTime() + n * HOUR);

let serial = 0;

async function campaign(balance: number) {
  serial += 1;
  const { id: accountId } = await db.account.create({ data: { name: `Stopped ${serial}` } });
  const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual" } });
  await db.creditBalance.create({ data: { accountId, balance } });
  const add = async (keyword: string) => {
    const saved = await createCampaign(
      accountId,
      profileId,
      { keywords: [keyword], language: "en", shape: { size: 3, spacing: 1000, pins: null, level: "standard" }, schedule: { frequency: "weekly", weekday: 1, hour: 9, timeZone: "UTC" }, center: null },
      { runNow: true },
      START,
    );
    assert.ok(saved.ok);
    return saved.campaign.id;
  };
  const run = (campaignId: string) => db.gridCampaignRun.findFirstOrThrow({ where: { campaignId } });
  return { accountId, add, run };
}

function scheduler(now: Date, runGrid: Deps["runGrid"]) {
  const finished: string[] = [];
  const deps: Deps = { now: () => now, clock: () => 0, runGrid, alertBalance: async () => {}, alertDrops: async () => {}, runFinished: async (_accountId, notice) => void finished.push(notice.campaignId) };
  return { finished, deps };
}

const sourceDown: Deps["runGrid"] = async () => ({ ok: false, codigo: "api" });
const noAddress: Deps["runGrid"] = async () => ({ ok: false, codigo: "sem_local" });

beforeEach(() => db.gridCampaign.deleteMany({}));

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("a campaign that is paused while a grid runs", () => {
  it("cancels the grid that would be tried again and frees its credits", async () => {
    const { accountId, add, run } = await campaign(27);
    const id = await add("bread");
    let held = 0;
    await runCampaigns(
      scheduler(START, async () => {
        held = (await run(id)).quotedCredits;
        await setCampaignActive(accountId, id, false, START);
        return { ok: false, codigo: "api" };
      }).deps,
    );
    assert.ok(held > 0);
    const stopped = await run(id);
    assert.deepEqual([stopped.status, stopped.error, stopped.quotedCredits], ["cancelled", "paused", 0]);
  });

  it("cancels a grid whose worker stopped, in the next hourly run", async () => {
    const { accountId, add, run } = await campaign(100);
    const id = await add("bread");
    await runCampaigns(scheduler(START, sourceDown).deps);
    await db.gridCampaignRun.updateMany({ where: { campaignId: id }, data: { status: "running", claimedAt: START } });
    await setCampaignActive(accountId, id, false, START);
    await runCampaigns(scheduler(hours(1), sourceDown).deps);
    assert.deepEqual([(await run(id)).status, (await run(id)).quotedCredits], ["cancelled", 0]);
  });

  it("leaves a grid alone that is still running", async () => {
    const { accountId, add, run } = await campaign(100);
    const id = await add("bread");
    await runCampaigns(scheduler(START, sourceDown).deps);
    await db.gridCampaignRun.updateMany({ where: { campaignId: id }, data: { status: "running", claimedAt: START } });
    await setCampaignActive(accountId, id, false, START);
    await runCampaigns(scheduler(START, sourceDown).deps);
    assert.equal((await run(id)).status, "running");
  });
});

describe("a run whose app stopped after its last grid", () => {
  async function finishedRun() {
    const { add } = await campaign(100);
    const id = await add("bread");
    const first = scheduler(START, noAddress);
    await runCampaigns(first.deps);
    assert.deepEqual(first.finished, [id]);
    return id;
  }
  const shown = async (id: string) => {
    const row = await db.gridCampaign.findUniqueOrThrow({ where: { id } });
    return [row.lastStatus, row.lastAt?.getTime()];
  };

  it("gets its summary and its notice in the next hourly run, once", async () => {
    const id = await finishedRun();
    await db.gridCampaign.update({ where: { id }, data: { lastStatus: null, lastSummaryJson: null, lastAt: null } });
    const next = scheduler(hours(1), noAddress);
    await runCampaigns(next.deps);
    assert.deepEqual(await shown(id), ["failed", START.getTime()]);
    await runCampaigns(next.deps);
    assert.deepEqual(next.finished, [id]);
  });

  it("gets its notice when the summary was saved and the notice was not sent", async () => {
    const id = await finishedRun();
    await db.gridCampaign.update({ where: { id }, data: { lastAt: null } });
    const again = scheduler(START, noAddress);
    await runCampaigns(again.deps);
    assert.deepEqual(again.finished, []);
    const next = scheduler(hours(1), noAddress);
    await runCampaigns(next.deps);
    assert.deepEqual(next.finished, [id]);
  });

  it("is left alone when it ended well", async () => {
    await finishedRun();
    const next = scheduler(hours(1), noAddress);
    await runCampaigns(next.deps);
    assert.deepEqual(next.finished, []);
  });
});
