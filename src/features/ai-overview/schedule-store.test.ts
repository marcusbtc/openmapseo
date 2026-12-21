import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "ai-schedule-"));
process.env.DATABASE_URL = `file:${path.join(directory, "ai.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { db } = await import("@/platform/db/db");
const { CURRENT_PRICE } = await import("@/features/gbp/prices");
const { replaceJobReporter } = await import("@/platform/observability/jobs");
const { saveAiSchedule, readAiSchedule, listAiSchedules, setAiScheduleActive, setAiScheduleGrid, deleteAiSchedule, runAiScheduleNow, runDueAiSchedules } = await import("./schedule-store");

type Check = NonNullable<Parameters<typeof runDueAiSchedules>[0]>["check"];

const SAVED = { billing: process.env.BILLING, percent: process.env.CREDIT_DISCOUNT_PERCENT };
const MONDAY = new Date("2026-12-21T12:00:00Z");
const INPUT = { searches: ["best bakery", "fresh bread"], engines: ["google" as const, "chatgpt" as const], country: "US" as const, schedule: { frequency: "weekly" as const, weekday: 1, hour: 9, timeZone: "UTC" } };

async function account() {
  const created = await db.account.create({ data: { name: "AI" } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Bakery", source: "manual" } });
  return { accountId: created.id, profileId: profile.id };
}

function fakeCheck(answer: "ok" | "saldo" = "ok") {
  const calls: Array<{ accountId: string; profileId: string; chave: string; confirmedCost: number }> = [];
  let cited = 0;
  const check: Check = async (accountId, profileId, request) => {
    calls.push({ accountId, profileId, chave: request.chave, confirmedCost: request.confirmedCost });
    if (answer === "saldo") return { ok: false, codigo: "saldo", saldo: 0, custo: request.confirmedCost };
    const round = `${profileId}:${request.chave}`;
    if (await db.aiOverviewCheck.count({ where: { accountId, round } })) return { ok: true, feitas: 4, falharam: 0, citado: 0, charged: 0, repetida: true };
    cited += 1;
    for (const [i, query] of request.buscas.entries()) {
      for (const engine of request.motores) {
        await db.aiOverviewCheck.create({ data: { accountId, profileId, round, query, engine, country: request.pais, status: "ok", cited: i < cited, doneAt: new Date() } });
      }
    }
    return { ok: true, feitas: 4, falharam: 0, citado: cited, charged: request.confirmedCost, repetida: false };
  };
  return { check, calls };
}

before(() => {
  delete process.env.BILLING;
  delete process.env.CREDIT_DISCOUNT_PERCENT;
});

after(async () => {
  if (SAVED.billing !== undefined) process.env.BILLING = SAVED.billing;
  if (SAVED.percent !== undefined) process.env.CREDIT_DISCOUNT_PERCENT = SAVED.percent;
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("AI visibility schedules", () => {
  it("keep one schedule per profile with its price per run and a monthly estimate, seen only by its account", async () => {
    const mine = await account();
    const other = await account();
    const saved = await saveAiSchedule(mine.accountId, mine.profileId, INPUT, MONDAY);
    assert.equal(saved.nextAt.toISOString(), "2026-12-28T09:00:00.000Z");
    assert.equal(saved.cost.perRun, 4 * CURRENT_PRICE.visaoIaBusca);
    assert.equal(saved.cost.perMonth, Math.ceil(4 * CURRENT_PRICE.visaoIaBusca * (52 / 12)));
    const again = await saveAiSchedule(mine.accountId, mine.profileId, { ...INPUT, schedule: { ...INPUT.schedule, frequency: "monthly" } }, MONDAY);
    assert.equal(again.id, saved.id);
    assert.equal(again.schedule.frequency, "monthly");
    assert.equal((await listAiSchedules(mine.accountId)).length, 1);
    assert.equal(await readAiSchedule(other.accountId, mine.profileId), null);
    assert.equal(await setAiScheduleActive(other.accountId, mine.profileId, false, MONDAY), null);
    assert.equal(await deleteAiSchedule(other.accountId, mine.profileId), false);
  });

  it("run each due slot once at the price shown, then move to the next slot", async () => {
    const { accountId, profileId } = await account();
    const saved = await saveAiSchedule(accountId, profileId, INPUT, MONDAY);
    const { check, calls } = fakeCheck();
    const due = new Date(saved.nextAt.getTime() + 60_000);
    const first = await runDueAiSchedules({ now: () => due, check });
    assert.equal(first.ok >= 1, true);
    const mine = calls.filter((c) => c.profileId === profileId);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].confirmedCost, saved.cost.perRun);
    await runDueAiSchedules({ now: () => due, check });
    assert.equal(calls.filter((c) => c.profileId === profileId).length, 1);
    const after = await readAiSchedule(accountId, profileId);
    assert.equal(after?.nextAt.toISOString(), "2027-01-04T09:00:00.000Z");
    assert.equal(after?.lastStatus, "ok");
    assert.equal(after?.history.length, 1);
  });

  it("do not run while paused, resume at the next slot without making up missed runs", async () => {
    const { accountId, profileId } = await account();
    await saveAiSchedule(accountId, profileId, INPUT, MONDAY);
    await setAiScheduleActive(accountId, profileId, false, MONDAY);
    const { check, calls } = fakeCheck();
    await runDueAiSchedules({ now: () => new Date("2027-02-01T12:00:00Z"), check });
    assert.equal(calls.filter((c) => c.profileId === profileId).length, 0);
    const resumed = await setAiScheduleActive(accountId, profileId, true, new Date("2027-02-01T12:00:00Z"));
    assert.equal(resumed?.active, true);
    assert.equal(resumed?.nextAt.toISOString(), "2027-02-08T09:00:00.000Z");
  });

  it("report a check that throws, with the job and the account, and record it as failed", async () => {
    const sent: Array<{ error: unknown; tags: Record<string, string> | undefined }> = [];
    const restore = replaceJobReporter(async (error, ctx) => {
      sent.push({ error, tags: ctx.tags });
    });
    try {
      const { accountId, profileId } = await account();
      const saved = await saveAiSchedule(accountId, profileId, INPUT, MONDAY);
      const failure = new TypeError("boom");
      const summary = await runDueAiSchedules({
        now: () => new Date(saved.nextAt.getTime() + 1000),
        check: async () => {
          throw failure;
        },
      });
      assert.equal(summary.failed, 1);
      assert.deepEqual(sent, [{ error: failure, tags: { job: "ai-visibility-schedules", account_id: accountId } }]);
      assert.equal((await readAiSchedule(accountId, profileId))?.lastStatus, "failed");
    } finally {
      restore();
    }
  });

  it("record a run the balance did not cover", async () => {
    const { accountId, profileId } = await account();
    const saved = await saveAiSchedule(accountId, profileId, INPUT, MONDAY);
    const { check } = fakeCheck("saldo");
    await runDueAiSchedules({ now: () => new Date(saved.nextAt.getTime() + 1000), check });
    assert.equal((await readAiSchedule(accountId, profileId))?.lastStatus, "balance");
  });

  it("run now only at the confirmed price and show the trend in the history", async () => {
    const { accountId, profileId } = await account();
    const saved = await saveAiSchedule(accountId, profileId, INPUT, MONDAY);
    const { check } = fakeCheck();
    assert.deepEqual(await runAiScheduleNow(accountId, profileId, saved.cost.perRun + 1, new Date("2026-12-22T10:00:00Z"), check), { ok: false, codigo: "confirmar", custo: saved.cost.perRun });
    const first = await runAiScheduleNow(accountId, profileId, saved.cost.perRun, new Date("2026-12-22T10:00:00Z"), check);
    assert.ok(first.ok);
    const second = await runAiScheduleNow(accountId, profileId, saved.cost.perRun, new Date("2026-12-23T10:00:00Z"), check);
    assert.ok(second.ok);
    const view = await readAiSchedule(accountId, profileId);
    assert.deepEqual(view?.history.map((h) => [h.checked, h.cited, h.percent, h.change]), [[4, 4, 100, 50], [4, 2, 50, null]]);
    assert.equal(view?.nextAt.toISOString(), saved.nextAt.toISOString());
    assert.equal(await deleteAiSchedule(accountId, profileId), true);
    assert.equal(await readAiSchedule(accountId, profileId), null);
  });

  it("repeat an AI grid with the schedule, priced into each run, and run it with its own key", async () => {
    const { accountId, profileId } = await account();
    await saveAiSchedule(accountId, profileId, INPUT, MONDAY);
    const grid = { prompt: "best bakery near me", size: 3 as const, spacing: 1000 as const, engines: ["ai_mode" as const] };
    const withGrid = await setAiScheduleGrid(accountId, profileId, grid);
    assert.deepEqual(withGrid?.grid, grid);
    assert.equal(withGrid?.cost.perRun, 4 * CURRENT_PRICE.visaoIaBusca + 9 * CURRENT_PRICE.visaoIaBusca);
    const { check, calls } = fakeCheck();
    const grids: Array<{ key: string; scheduleId: string; prompt: string }> = [];
    const runGrid = async (_a: string, _p: string, g: { prompt: string }, _c: string, key: string, scheduleId: string) => {
      grids.push({ key, scheduleId, prompt: g.prompt });
      return { ok: true as const, id: "g1", repeated: false, charged: 18, answers: 9, failed: 0, saiv: 33 };
    };
    const done = await runAiScheduleNow(accountId, profileId, withGrid!.cost.perRun, new Date("2026-12-22T10:00:00Z"), check, runGrid);
    assert.equal(done.ok, true);
    assert.equal(calls[0]?.confirmedCost, 4 * CURRENT_PRICE.visaoIaBusca);
    assert.equal(grids.length, 1);
    assert.equal(grids[0]?.key, `${calls[0]?.chave}-g`);
    assert.equal(grids[0]?.scheduleId, withGrid?.id);
    assert.equal((await setAiScheduleGrid(accountId, profileId, null))?.grid, null);
  });
});
