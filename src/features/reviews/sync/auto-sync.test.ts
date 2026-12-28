import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { ReviewInput } from "@/platform/google-business/replies-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "auto-sync-"));
process.env.DATABASE_URL = `file:${path.join(directory, "reviews.db")}`;
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { LocalPostsError } = await import("@/platform/google-business/local-posts-api");
const { readAutoSync, runReviewAutoSync, saveAutoSync } = await import("./auto-sync");
const { inboxProfiles, listInbox } = await import("../inbox/inbox-store");
const { EMPTY_FILTER } = await import("../inbox/inbox");
const { SYNC_LOCATIONS_PER_RUN } = await import("./throttle");
const { alertNewReviews } = await import("@/features/alerts/service");
const { replaceJobReporter } = await import("@/platform/observability/jobs");

type LocationsGoogle = import("@/platform/google-business/replies").LocationsGoogle;
type ProfileReviews = import("@/features/alerts/service").ProfileReviews;

const HOUR = 3_600_000;
let clock = Date.parse("2027-02-01T12:07:00Z");
let serial = 0;

function review(location: string, id: string, stars: number, iso: string): ReviewInput {
  return { id: `${location}/reviews/${id}`, author: `Client ${id}`, stars, text: `Text ${id}`, createdAt: iso, googleReply: null };
}

function fakeGoogle(data: Record<string, ReviewInput[]>, failure: Error | null = null) {
  const calls: Array<{ accountId: string; location: string }> = [];
  const notified: Array<{ accountId: string; found: ProfileReviews[] }> = [];
  const deps = {
    open: async <T,>(accountId: string, run: (google: LocationsGoogle) => Promise<T>) => {
      if (failure) throw failure;
      return run({
        list: async (location: string) => {
          calls.push({ accountId, location });
          return data[location] ?? [];
        },
        read: async (location: string, name: string) => data[location]!.find((item) => item.id === name)!,
        reply: async () => "",
      });
    },
    pace: { wait: async () => undefined },
    now: () => new Date(clock),
    notify: async (accountId: string, found: ProfileReviews[]) => {
      notified.push({ accountId, found });
    },
  };
  return { calls, notified, deps, accounts: () => [...new Set(calls.map((call) => call.accountId))] };
}

async function account(options: { connected?: boolean; frequency?: string; profiles?: number } = {}) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Agency ${serial}` } });
  const profiles = [];
  for (let index = 0; index < (options.profiles ?? 2); index += 1) {
    profiles.push(await db.googleProfile.create({ data: { accountId: created.id, name: `Shop ${serial}-${index}`, source: "google_empresa", googleLocation: `accounts/${serial}/locations/${index}` } }));
  }
  await db.connectedAccount.create({
    data: { accountId: created.id, network: "GOOGLE_BUSINESS", encryptedToken: "unused", externalAccountId: `accounts/${serial}/locations/0`, displayName: "Shop", validatedAt: options.connected === false ? null : new Date(clock) },
  });
  if (options.frequency) await db.reviewAutoSync.create({ data: { accountId: created.id, frequency: options.frequency } });
  return { accountId: created.id, profiles, locations: profiles.map((p) => p.googleLocation!) };
}

beforeEach(async () => {
  await db.connectedAccount.deleteMany({});
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("review auto-sync", () => {
  it("keeps going when another run creates the row of the account first", async () => {
    const shop = await account();
    await db.$executeRawUnsafe("CREATE TRIGGER rival BEFORE INSERT ON review_auto_syncs BEGIN INSERT INTO review_auto_syncs (account_id, updated_at) VALUES (NEW.account_id, NEW.updated_at); END");
    try {
      const summary = await runReviewAutoSync(fakeGoogle({}).deps);
      assert.equal(summary.accounts, 1);
    } finally {
      await db.$executeRawUnsafe("DROP TRIGGER rival");
    }
    assert.equal(await db.reviewAutoSync.count({ where: { accountId: shop.accountId } }), 1);
  });

  it("syncs every connected account on the default every 6 hours, and skips accounts set to off or without a working Google connection", async () => {
    const standard = await account();
    const off = await account({ frequency: "off" });
    const dropped = await account({ connected: false });
    const daily = await account({ frequency: "daily" });
    const google = fakeGoogle({ [standard.locations[0]!]: [review(standard.locations[0]!, "a1", 5, "2027-01-30T10:00:00Z")] });
    const summary = await runReviewAutoSync(google.deps);
    assert.deepEqual(google.accounts().sort(), [standard.accountId, daily.accountId].sort());
    assert.ok(!google.accounts().includes(off.accountId));
    assert.ok(!google.accounts().includes(dropped.accountId));
    assert.equal(summary.accounts, 2);
    assert.equal(summary.locations, 4);
    const inbox = await listInbox(standard.accountId, await inboxProfiles(standard.accountId), EMPTY_FILTER, { offset: 0, limit: 10 });
    assert.equal(inbox.total, 1);
    const row = await db.reviewAutoSync.findUniqueOrThrow({ where: { accountId: standard.accountId } });
    assert.equal(row.frequency, "every_6_hours");
    assert.equal(row.lastRunAt?.getTime(), clock);
    assert.equal(row.claimedUntil, null);
  });

  it("waits the interval: 6 hours by default, 24 hours on daily", async () => {
    const standard = await account();
    const daily = await account({ frequency: "daily" });
    await runReviewAutoSync(fakeGoogle({}).deps);
    clock += 5 * HOUR;
    let google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.accounts(), []);
    clock += HOUR;
    google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.accounts(), [standard.accountId]);
    clock += 18 * HOUR;
    google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.accounts().sort(), [standard.accountId, daily.accountId].sort());
  });

  it("does not fetch a profile that was fetched by hand within the interval", async () => {
    const shop = await account();
    await db.reviewSync.create({ data: { accountId: shop.accountId, location: shop.locations[0]!, lastSyncAt: new Date(clock - HOUR) } });
    const google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.calls.map((call) => call.location), [shop.locations[1]]);
  });

  it("passes only reviews that are new since the last fetch to the new-review alert, never the backlog of a first fetch", async () => {
    const shop = await account({ profiles: 1 });
    const location = shop.locations[0]!;
    const old = review(location, "old", 4, "2026-12-01T10:00:00Z");
    let google = fakeGoogle({ [location]: [old] });
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.notified, []);
    clock += 6 * HOUR;
    const fresh = review(location, "fresh", 1, new Date(clock - HOUR).toISOString());
    google = fakeGoogle({ [location]: [fresh, old] });
    await runReviewAutoSync(google.deps);
    assert.equal(google.notified.length, 1);
    assert.equal(google.notified[0]!.found[0]!.profile.id, shop.profiles[0]!.id);
    assert.deepEqual(google.notified[0]!.found[0]!.reviews.map((r) => r.id), [fresh.id]);
    const inbox = await listInbox(shop.accountId, await inboxProfiles(shop.accountId), EMPTY_FILTER, { offset: 0, limit: 10 });
    assert.deepEqual(inbox.rows.map((row) => row.id.split("/").at(-1)), ["fresh", "old"]);
  });

  it("tells the new reviews of every business of a fetch at once", async () => {
    const shop = await account();
    await runReviewAutoSync(fakeGoogle({}).deps);
    clock += 6 * HOUR;
    const iso = new Date(clock - HOUR).toISOString();
    const google = fakeGoogle(Object.fromEntries(shop.locations.map((location) => [location, [review(location, "bad", 1, iso)]])));
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.notified.map(({ found }) => found.map(({ profile }) => profile.id).sort()), [shop.profiles.map(({ id }) => id).sort()]);
  });

  it("stores the new-review alert under the same key the profile watcher uses, once", async () => {
    const shop = await account({ profiles: 1 });
    const profile = { id: shop.profiles[0]!.id, name: shop.profiles[0]!.name, location: shop.locations[0]! };
    const fresh = review(profile.location, "Xy9", 2, new Date(clock).toISOString());
    const first = await alertNewReviews(shop.accountId, [{ profile, reviews: [fresh] }]);
    const again = await alertNewReviews(shop.accountId, [{ profile, reviews: [fresh] }]);
    assert.equal(first.newAlerts, 1);
    assert.equal(again.newAlerts, 0);
    const stored = await db.profileAlert.findMany({ where: { accountId: shop.accountId } });
    assert.deepEqual(
      stored.map((a) => [a.type, a.key, a.profileId]),
      [["avaliacao_negativa", `avaliacao:${profile.id}:Xy9`, profile.id]],
    );
  });

  it("skips an account another run holds the lock on, and takes it once the lock expires", async () => {
    const shop = await account();
    await db.reviewAutoSync.create({ data: { accountId: shop.accountId, claimedUntil: new Date(clock + 60_000) } });
    let google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.accounts(), []);
    clock += 2 * 60_000;
    google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.deepEqual(google.accounts(), [shop.accountId]);
  });

  it("leaves the lock of a newer run alone when it ends after its own lock", async () => {
    const shop = await account();
    const lock = async () => (await db.reviewAutoSync.findUniqueOrThrow({ where: { accountId: shop.accountId } })).claimedUntil?.getTime();
    const slow = fakeGoogle({});
    let newer: number | undefined;
    await runReviewAutoSync({
      ...slow.deps,
      open: async <T,>(accountId: string, run: (google: LocationsGoogle) => Promise<T>) => {
        newer = clock + 11 * 60_000;
        await db.reviewAutoSync.update({ where: { accountId }, data: { claimedUntil: new Date(newer) } });
        return slow.deps.open(accountId, run);
      },
    });
    assert.ok(newer);
    assert.equal(await lock(), newer);
  });

  it("works in batches: the limit and the time budget leave the other accounts for the next hourly run", async () => {
    const shops = [await account(), await account(), await account()];
    const ids = shops.map((shop) => shop.accountId);
    let google = fakeGoogle({});
    const limited = await runReviewAutoSync(google.deps, { limit: 1 });
    assert.equal(limited.due, 1);
    assert.equal(google.accounts().length, 1);
    google = fakeGoogle({});
    const budget = await runReviewAutoSync(google.deps, { budgetMs: 0 });
    assert.equal(budget.due, 2);
    assert.equal(budget.accounts, 1);
    assert.equal(google.accounts().length, 1);
    const stamped = await db.reviewAutoSync.count({ where: { accountId: { in: ids }, lastRunAt: { not: null } } });
    assert.equal(stamped, 2);
    google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.equal(google.accounts().length, 1);
    assert.equal(await db.reviewAutoSync.count({ where: { accountId: { in: ids }, lastRunAt: { not: null } } }), 3);
  });

  it("keeps the turn of an account with more profiles than one call fetches, so the next run fetches only the rest", async () => {
    const big = await account({ profiles: SYNC_LOCATIONS_PER_RUN + 1 });
    let google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.equal(google.calls.length, SYNC_LOCATIONS_PER_RUN);
    assert.equal((await db.reviewAutoSync.findUniqueOrThrow({ where: { accountId: big.accountId } })).lastRunAt, null);
    clock += HOUR;
    google = fakeGoogle({});
    await runReviewAutoSync(google.deps);
    assert.equal(google.calls.length, 1);
    assert.equal((await db.reviewAutoSync.findUniqueOrThrow({ where: { accountId: big.accountId } })).lastRunAt?.getTime(), clock);
  });

  it("records a dropped connection and waits the interval before trying again", async () => {
    const shop = await account();
    const google = fakeGoogle({}, new LocalPostsError("token"));
    const summary = await runReviewAutoSync(google.deps);
    assert.equal(summary.errors, 1);
    const row = await db.reviewAutoSync.findUniqueOrThrow({ where: { accountId: shop.accountId } });
    assert.equal(row.lastError, "g_token");
    assert.equal(row.lastRunAt?.getTime(), clock);
  });

  it("reports a failure that is not a dropped Google connection to error monitoring, once, with the job and the account", async () => {
    const sent: Array<{ error: unknown; tags: Record<string, string> | undefined }> = [];
    const restore = replaceJobReporter(async (error, ctx) => {
      sent.push({ error, tags: ctx.tags });
    });
    try {
      const broken = await account();
      const failure = new TypeError("boom");
      await runReviewAutoSync(fakeGoogle({}, failure).deps);
      assert.equal(sent.length, 1);
      assert.equal(sent[0]!.error, failure);
      assert.deepEqual(sent[0]!.tags, { job: "review-auto-sync", account_id: broken.accountId });
      await db.connectedAccount.deleteMany({});
      await account();
      await runReviewAutoSync(fakeGoogle({}, new LocalPostsError("token")).deps);
      assert.equal(sent.length, 1);
    } finally {
      restore();
    }
  });

  it("reads and saves the setting, with the last sync time and the next run", async () => {
    const shop = await account();
    let setting = await readAutoSync(shop.accountId, { now: new Date(clock) });
    assert.deepEqual(setting, { frequency: "every_6_hours", lastSyncedAt: null, nextRunAt: new Date(clock) });
    await db.reviewSync.create({ data: { accountId: shop.accountId, location: shop.locations[1]!, lastSyncAt: new Date(clock - HOUR) } });
    await saveAutoSync(shop.accountId, "daily");
    await db.reviewAutoSync.update({ where: { accountId: shop.accountId }, data: { lastRunAt: new Date(clock - HOUR) } });
    setting = await readAutoSync(shop.accountId, { now: new Date(clock) });
    assert.deepEqual(setting, { frequency: "daily", lastSyncedAt: new Date(clock - HOUR), nextRunAt: new Date(clock + 23 * HOUR) });
    await saveAutoSync(shop.accountId, "off");
    assert.deepEqual(await readAutoSync(shop.accountId, { now: new Date(clock) }), { frequency: "off", lastSyncedAt: new Date(clock - HOUR), nextRunAt: null });
    assert.deepEqual(await readAutoSync(shop.accountId, { allowed: [shop.profiles[0]!.id], now: new Date(clock) }), { frequency: "off", lastSyncedAt: null, nextRunAt: null });
  });
});
