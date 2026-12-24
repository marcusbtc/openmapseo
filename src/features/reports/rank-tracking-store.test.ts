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
const directory = mkdtempSync(path.join(tmpdir(), "rank-report-"));
process.env.DATABASE_URL = `file:${path.join(directory, "report.db")}`;
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { buildReport } = await import("./monthly/monthly-store");
const { readData } = await import("./report-data");
const { reportByToken } = await import("./shared-report/load-shared");

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

let serial = 0;

function points(ranks: Array<number | null>): string {
  return JSON.stringify(ranks.map((rank, i) => ({ row: 0, column: i, latitude: -23.5, longitude: -46.6 + i / 100, rank })));
}

async function grid(accountId: string, profileId: string, campaignId: string, keyword: string, readAt: string, ranks: Array<number | null>, status = "done") {
  serial += 1;
  const reading = await db.gridReading.create({
    data: { accountId, profileId, reference: `grade:${profileId}:${serial}`, keyword, size: 3, source: "real", pointsJson: points(ranks), average: 3, nearAverage: 3, inTop3: 1, inTop20: 3, total: ranks.length, readAt: new Date(readAt) },
  });
  await db.gridCampaignRun.create({ data: { campaignId, accountId, keyword, slotAt: new Date(readAt), status, readyAt: new Date(readAt), finishedAt: new Date(readAt), gridReadingId: status === "done" ? reading.id : null } });
}

async function setup() {
  const account = await db.account.create({ data: { name: "Agency" } });
  const profile = await db.googleProfile.create({ data: { accountId: account.id, name: "Bakery Bella", source: "google_empresa" } });
  const other = await db.googleProfile.create({ data: { accountId: account.id, name: "Other shop", source: "google_empresa" } });
  const campaign = await db.gridCampaign.create({
    data: { accountId: account.id, profileId: profile.id, keywordsJson: JSON.stringify(["bakery", "croissant"]), size: 3, frequency: "weekly", weekday: 1, hour: 9, nextAt: new Date("2027-02-08T12:00:00Z") },
  });
  return { accountId: account.id, profileId: profile.id, otherId: other.id, campaignId: campaign.id };
}

describe("the monthly report reads the campaign runs", () => {
  it("adds every campaign keyword with its latest run and the run about 30 days earlier, from the campaign runs only", async () => {
    const s = await setup();
    await grid(s.accountId, s.profileId, s.campaignId, "bakery", "2027-01-27T09:00:00Z", [1, 2, null]);
    await grid(s.accountId, s.profileId, s.campaignId, "bakery", "2026-12-28T09:00:00Z", [4, null, null]);
    await grid(s.accountId, s.profileId, s.campaignId, "croissant", "2027-01-27T09:00:00Z", [5, 5, 5], "failed");
    await db.gridReading.create({
      data: { accountId: s.accountId, profileId: s.profileId, reference: "grade:hand", keyword: "croissant", size: 3, source: "real", pointsJson: points([1, 1, 1]), average: 1, nearAverage: 1, inTop3: 3, inTop20: 3, total: 3, readAt: new Date("2027-01-20T09:00:00Z") },
    });
    const report = await buildReport({ accountId: s.accountId, perfilId: s.profileId, periodo: "2027-01", language: "en", agora: new Date("2027-02-02T12:00:00Z") });
    const data = readData(report!.dataJson)!;
    assert.deepEqual(data.rankTracking?.keywords.map((k) => [k.keyword, k.latest?.readAt ?? null, k.previous?.readAt ?? null]), [
      ["bakery", "2027-01-27T09:00:00.000Z", "2026-12-28T09:00:00.000Z"],
      ["croissant", null, null],
    ]);
    assert.equal(data.rankTracking?.keywords[0]!.latest?.solv, 67);
  });

  it("leaves the section out for a profile without campaigns, and keeps a saved report as it was built", async () => {
    const s = await setup();
    const plain = await buildReport({ accountId: s.accountId, perfilId: s.otherId, periodo: "2027-01", language: "en", agora: new Date("2027-02-02T12:00:00Z") });
    assert.equal("rankTracking" in readData(plain!.dataJson)!, false);
    const before = await buildReport({ accountId: s.accountId, perfilId: s.profileId, periodo: "2027-01", language: "en", agora: new Date("2027-02-02T12:00:00Z") });
    await grid(s.accountId, s.profileId, s.campaignId, "bakery", "2027-01-29T09:00:00Z", [1, 1, 1]);
    const shared = await reportByToken(before!.token);
    assert.equal(shared?.dados.rankTracking?.keywords[0]!.latest, null);
  });
});
