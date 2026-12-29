import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import { mermaidOf, section } from "../../../scripts/diagrams.mjs";

const { db } = await import("@/platform/db/db");
const { createCampaign, setCampaignActive } = await import("./store");
const { ATTEMPTS_MAX } = await import("./model");
const { runCampaigns } = await import("./scheduler");

type Deps = NonNullable<Parameters<typeof runCampaigns>[0]>;
type Work = Deps["runGrid"];

const PAGE = fileURLToPath(new URL("../../../docs/diagrams.md", import.meta.url));
const START = new Date("2027-02-01T12:00:00Z");
const DAY_MS = 86_400_000;
const later = (days: number) => new Date(START.getTime() + days * DAY_MS);
const drawn = new Set([...mermaidOf(section(readFileSync(PAGE, "utf8"), "Scheduled work"))[1]!.matchAll(/^ {2}(\S+) --> (\S+): .+$/gm)].map(([, from, to]) => `${from} --> ${to}`));

await db.$executeRawUnsafe("CREATE TABLE changes (step INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)");
await db.$executeRawUnsafe("CREATE TRIGGER run_added AFTER INSERT ON grid_campaign_runs BEGIN INSERT INTO changes (name) VALUES ('[*] --> ' || NEW.status); END");
await db.$executeRawUnsafe("CREATE TRIGGER run_changed AFTER UPDATE ON grid_campaign_runs WHEN OLD.status <> NEW.status OR OLD.attempts <> NEW.attempts BEGIN INSERT INTO changes (name) VALUES (OLD.status || ' --> ' || NEW.status); END");

const noGrid = (codigo: string): Work => async () => ({ ok: false, codigo });
const grid: Work = async () => ({ ok: true, id: "a-saved-grid", charged: 3 });
const hourlyJob = (now: Date, runGrid: Work) => runCampaigns({ now: () => now, clock: () => 0, runGrid, alertBalance: async () => {}, alertDrops: async () => {}, runFinished: async () => {} }, { concurrency: 1 });

async function campaign(keywords: string[], { balance = 100, runNow = true } = {}) {
  const { id: accountId } = await db.account.create({ data: { name: "Bakery owner" } });
  const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual" } });
  await db.creditBalance.create({ data: { accountId, balance } });
  const saved = await createCampaign(
    accountId,
    profileId,
    { keywords, language: "en", shape: { size: 3, spacing: 1000, pins: null, level: "standard" }, schedule: { frequency: "weekly", weekday: 1, hour: 9, timeZone: "UTC" }, center: null },
    { runNow },
    START,
  );
  assert.ok(saved.ok);
  return { accountId, profileId, id: saved.campaign.id };
}

async function waiting(keyword: string) {
  const made = await campaign([keyword]);
  await hourlyJob(START, noGrid("api"));
  return made;
}

const workerStops = (campaignId: string) => db.gridCampaignRun.updateMany({ where: { campaignId }, data: { status: "running", claimedAt: START } });

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("the diagram of a scheduled grid", () => {
  it("has every change of state that the real job makes, and no other", async () => {
    await campaign(["a grid that arrives"]);
    await hourlyJob(START, grid);
    await campaign(["an error that will not change"]);
    await hourlyJob(START, noGrid("sem_local"));
    await campaign(["bread", "cake"]);
    await hourlyJob(START, noGrid("saldo"));
    await db.gridCampaign.deleteMany();

    await campaign(["a provider that stays down"]);
    for (let day = 0; day < ATTEMPTS_MAX; day += 1) await hourlyJob(later(day), noGrid("api"));
    await db.gridCampaign.deleteMany();

    await campaign(["no credits on the day"], { balance: 0, runNow: false });
    await hourlyJob(later(8), grid);
    await db.gridCampaign.deleteMany();

    const removed = await campaign(["a business that left"], { runNow: false });
    await db.googleProfile.update({ where: { id: removed.profileId }, data: { active: false } });
    await hourlyJob(later(8), grid);

    const silent = await waiting("a worker that stops");
    await workerStops(silent.id);
    await hourlyJob(later(1), grid);

    const paused = await waiting("a paused campaign");
    await setCampaignActive(paused.accountId, paused.id, false, START);
    const both = await waiting("paused, and its worker stopped");
    await workerStops(both.id);
    await setCampaignActive(both.accountId, both.id, false, START);
    await hourlyJob(later(1), grid);

    const changes = await db.$queryRawUnsafe<Array<{ name: string }>>("SELECT DISTINCT name FROM changes");
    assert.deepEqual(changes.map(({ name }) => name).sort(), [...drawn].sort());
  });
});
