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
const directory = mkdtempSync(path.join(tmpdir(), "insights-sync-"));
process.env.DATABASE_URL = `file:${path.join(directory, "sync.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { db } = await import("@/platform/db/db");
const { METRICAS, PerformanceError } = await import("@/platform/google-business/performance-api");
const { backfillInsightsHistory } = await import("./history-sync");

type Deps = NonNullable<Parameters<typeof backfillInsightsHistory>[0]>;
type Serie = Awaited<ReturnType<ReturnType<Parameters<Parameters<Deps["withGoogle"]>[1]>[0]>["daily"]>>;

const TODAY = new Date("2026-12-18T12:00:00Z");

async function account(connected: boolean, locations: Array<{ location: string | null; active?: boolean }>) {
  const created = await db.account.create({ data: { name: "Sync" } });
  if (connected) {
    await db.connectedAccount.create({ data: { accountId: created.id, network: "GOOGLE_BUSINESS", displayName: "Bakery", externalAccountId: "accounts/9/locations/1", encryptedToken: "x", validatedAt: new Date() } });
  }
  for (const [i, l] of locations.entries()) {
    await db.googleProfile.create({ data: { accountId: created.id, name: `P${i}`, source: "manual", googleLocation: l.location, active: l.active ?? true } });
  }
  return created.id;
}

function fakeDeps(failing: Set<string> = new Set()) {
  const seen: Array<{ accountId: string; location: string; kind: string }> = [];
  const deps: Deps = {
    now: () => TODAY,
    clock: () => 0,
    async withGoogle(accountId, run) {
      if (failing.has(accountId)) throw new PerformanceError("token");
      return run((location) => ({
        async daily() {
          seen.push({ accountId, location, kind: "daily" });
          const s = Object.fromEntries(METRICAS.map((m) => [m, new Map<string, number>()])) as Serie;
          s.CALL_CLICKS.set("2026-12-17", 3);
          return s;
        },
        async termos() {
          seen.push({ accountId, location, kind: "terms" });
          return [];
        },
      }));
    },
  };
  return { deps, seen };
}

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("daily insights backfill", () => {
  it("syncs the connected business and every active linked profile of connected accounts only, and goes on past a failing account", async () => {
    const good = await account(true, [{ location: "accounts/9/locations/2" }, { location: "accounts/9/locations/1" }, { location: "accounts/9/locations/3", active: false }, { location: "not-a-location" }, { location: null }]);
    const broken = await account(true, [{ location: "accounts/9/locations/4" }]);
    const offline = await account(false, [{ location: "accounts/9/locations/5" }]);
    const { deps, seen } = fakeDeps(new Set([broken]));
    const result = await backfillInsightsHistory(deps, { maxMonths: 1 });
    const synced = [...new Set(seen.filter((s) => s.kind === "daily").map((s) => `${s.accountId}|${s.location}`))].sort();
    assert.deepEqual(synced, [`${good}|accounts/9/locations/1`, `${good}|accounts/9/locations/2`].sort());
    assert.ok(!seen.some((s) => s.accountId === offline));
    assert.equal(result.failed, 1);
    assert.equal(result.locations, 2);
    assert.equal(result.months, 2);
    assert.equal(await db.insightsDay.count({ where: { accountId: good } }), 2);
  });
});
