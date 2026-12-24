import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { ReportData } from "../report-data";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "client-view-"));
process.env.DATABASE_URL = `file:${path.join(directory, "view.db")}`;
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { buildReport } = await import("../monthly/monthly-store");
const { readData } = await import("../report-data");
const { reportByToken } = await import("./load-shared");
const { hidesNext, saveHidesNext } = await import("./client-view");
const { withoutLastReport } = await import("../monthly/schedule-store");

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

async function setup() {
  const account = await db.account.create({ data: { name: "Agency" } });
  const profile = await db.googleProfile.create({ data: { accountId: account.id, name: "Fetal Center", source: "google_empresa" } });
  const other = await db.googleProfile.create({ data: { accountId: account.id, name: "All Talent", source: "google_empresa" } });
  return { accountId: account.id, profileId: profile.id, otherId: other.id };
}

describe("what the client sees", () => {
  it("a report already built stops listing the searches that name another business of the account", async () => {
    const { accountId, profileId } = await setup();
    const report = await buildReport({ accountId, perfilId: profileId, periodo: "2026-11", language: "en", agora: new Date("2026-12-05T12:00:00Z") });
    const insights: NonNullable<ReportData["insights"]> = { from: "2026-11-01", to: "2026-11-30", views: 10, search: 5, maps: 5, calls: 1, routes: 1, site: 1, actions: 3, previous: null, terms: ["fetal center", "all talent", "ultrasound"] };
    await db.clientReport.update({ where: { id: report!.id }, data: { dataJson: JSON.stringify({ ...readData(report!.dataJson)!, insights }) } });
    assert.deepEqual((await reportByToken(report!.token))?.dados.insights?.terms, ["fetal center", "ultrasound"]);
  });

  it("hides the next steps of one client only, also in a report already built, and keeps the sending as it was", async () => {
    const { accountId, profileId, otherId } = await setup();
    const report = await buildReport({ accountId, perfilId: profileId, periodo: "2026-11", language: "en", agora: new Date("2026-12-05T12:00:00Z") });
    assert.equal((await reportByToken(report!.token))?.hideNext, false);
    await saveHidesNext({ accountId, profileId }, true, "es");
    assert.equal((await reportByToken(report!.token))?.hideNext, true);
    assert.equal(await hidesNext({ accountId, profileId: otherId }), false);
    const created = await db.reportSchedule.findFirstOrThrow({ where: { accountId, profileId } });
    assert.deepEqual([created.active, created.emails, created.language], [false, "", "es"]);

    await db.reportSchedule.update({ where: { id: created.id }, data: { active: true, emails: "owner@example.com", day: 9, language: "en" } });
    await saveHidesNext({ accountId, profileId }, false, "es");
    const kept = await db.reportSchedule.findFirstOrThrow({ where: { accountId, profileId } });
    assert.deepEqual([kept.hideNext, kept.active, kept.emails, kept.day, kept.language], [false, true, "owner@example.com", 9, "en"]);
  });

  it("a client with last month's report is left out of the ones to build", async () => {
    const { accountId, profileId, otherId } = await setup();
    const now = new Date("2026-12-05T12:00:00Z");
    await buildReport({ accountId, perfilId: profileId, periodo: "2026-11", language: "en", agora: now });
    await buildReport({ accountId, perfilId: otherId, periodo: "2026-12", language: "en", agora: now });
    const left = await withoutLastReport(accountId, [{ id: profileId }, { id: otherId }], now);
    assert.deepEqual(left, [{ id: otherId }]);
  });
});
