import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { backoffUntil, dueLocations, GOOGLE_GAP_MS, LOCATION_GAP_MS, pacer, sharedPacer, SYNC_FRESH_MS, type SyncMark } from "./throttle";
import { EMPTY_FILTER, filterFromSearch, inboxWhere, locationsOf, visibleProfiles, canDraft, dayAfter } from "../inbox/inbox";
import { inboxErrorKey, reasonKey } from "../inbox/inbox-view";

const NOW = new Date("2027-01-10T12:00:00Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

describe("per-location sync throttle", () => {
  const targets = [{ location: "accounts/1/locations/a" }, { location: "accounts/1/locations/b" }, { location: "accounts/1/locations/c" }];

  it("fetches a location that was never fetched, and skips one fetched less than 10 minutes ago", () => {
    const marks = new Map<string, SyncMark>([["accounts/1/locations/b", { lastSyncAt: minutes(-3), nextAllowedAt: null }]]);
    const { due, waiting } = dueLocations(targets, marks, NOW);
    assert.deepEqual(due.map((item) => item.location), ["accounts/1/locations/a", "accounts/1/locations/c"]);
    assert.equal(waiting.length, 1);
    assert.equal(waiting[0]!.until.getTime(), minutes(-3).getTime() + SYNC_FRESH_MS);
  });

  it("keeps a location in back-off after a Google failure even when forced", () => {
    const marks = new Map<string, SyncMark>([["accounts/1/locations/a", { lastSyncAt: minutes(-60), nextAllowedAt: minutes(5) }]]);
    const { due } = dueLocations(targets, marks, NOW, { force: true });
    assert.deepEqual(due.map((item) => item.location), ["accounts/1/locations/b", "accounts/1/locations/c"]);
  });

  it("caps the run and serves the oldest fetch first", () => {
    const marks = new Map<string, SyncMark>([
      ["accounts/1/locations/a", { lastSyncAt: minutes(-30), nextAllowedAt: null }],
      ["accounts/1/locations/b", { lastSyncAt: minutes(-90), nextAllowedAt: null }],
      ["accounts/1/locations/c", { lastSyncAt: minutes(-60), nextAllowedAt: null }],
    ]);
    const { due, waiting } = dueLocations(targets, marks, NOW, { limit: 2 });
    assert.deepEqual(due.map((item) => item.location), ["accounts/1/locations/b", "accounts/1/locations/c"]);
    assert.deepEqual(waiting.map((item) => item.location), ["accounts/1/locations/a"]);
  });

  it("doubles the back-off on each failure up to six hours", () => {
    assert.equal(backoffUntil(1, NOW).getTime() - NOW.getTime(), 15 * 60_000);
    assert.equal(backoffUntil(2, NOW).getTime() - NOW.getTime(), 30 * 60_000);
    assert.equal(backoffUntil(20, NOW).getTime() - NOW.getTime(), 6 * 60 * 60_000);
  });

  it("spaces every Google call and calls to the same location further apart", async () => {
    let clock = 0;
    const stamps: Array<[string, number]> = [];
    const pace = pacer({ now: () => clock, sleep: async (ms) => void (clock += ms) });
    for (const location of ["a", "b", "a", "a", "c"]) {
      await pace.wait(location);
      stamps.push([location, clock]);
    }
    for (let i = 1; i < stamps.length; i += 1) assert.ok(stamps[i]![1] - stamps[i - 1]![1] >= GOOGLE_GAP_MS, `gap before call ${i}`);
    const sameLocation = stamps.filter(([location]) => location === "a").map(([, at]) => at);
    for (let i = 1; i < sameLocation.length; i += 1) assert.ok(sameLocation[i]! - sameLocation[i - 1]! >= LOCATION_GAP_MS);
  });

  it("shares one pacer between runs in the same server, so two runs at once still keep the gaps", () => {
    assert.equal(sharedPacer(), sharedPacer());
  });

  it("queues concurrent waits instead of letting them through together", async () => {
    let clock = 0;
    const pace = pacer({ now: () => clock, sleep: async (ms) => void (clock += ms) });
    const stamps: number[] = [];
    await Promise.all(["x", "y", "z"].map(async (location) => {
      await pace.wait(location);
      stamps.push(clock);
    }));
    assert.deepEqual(stamps, [0, GOOGLE_GAP_MS, GOOGLE_GAP_MS * 2]);
  });
});

describe("all-profiles inbox filters", () => {
  const profiles = [
    { id: "p1", name: "Bakery Centro", location: "accounts/1/locations/a" },
    { id: "p2", name: "Bakery Norte", location: "accounts/1/locations/b" },
  ];

  it("reads profile, rating, reply, stage and dates from the address", () => {
    const filter = filterFromSearch({ p: "p2", e: "45", r: "no", s: "awaiting", from: "2027-01-01", to: "2027-01-31" });
    assert.equal(filter.profileId, "p2");
    assert.deepEqual(filter.stars, [4, 5]);
    assert.equal(filter.replied, false);
    assert.deepEqual(filter.states, ["awaiting"]);
    assert.equal(filter.since?.toISOString(), "2027-01-01T00:00:00.000Z");
    assert.equal(filter.until?.toISOString(), "2027-02-01T00:00:00.000Z");
    assert.deepEqual(filterFromSearch({ e: "9", r: "maybe", s: "nope", from: "2027-02-30" }), EMPTY_FILTER);
  });

  it("builds the query for the chosen profile only and the reply filter", () => {
    const filter = { ...EMPTY_FILTER, profileId: "p1", replied: false, stars: [4, 5] };
    const where = inboxWhere("acc", locationsOf(profiles, filter), filter);
    assert.deepEqual(where.location, { in: ["accounts/1/locations/a"] });
    assert.deepEqual(where.stars, { in: [4, 5] });
    assert.deepEqual(where.AND, [{ googleReply: null, state: { not: "published" } }]);
    const replied = inboxWhere("acc", locationsOf(profiles, EMPTY_FILTER), { ...EMPTY_FILTER, replied: true, until: dayAfter("2027-01-05") });
    assert.deepEqual(replied.location, { in: ["accounts/1/locations/a", "accounts/1/locations/b"] });
    assert.deepEqual(replied.reviewedAt, { lt: new Date("2027-01-06T00:00:00.000Z") });
  });

  it("limits a restricted role to the profiles released to it", () => {
    assert.deepEqual(visibleProfiles(profiles, ["p2"]).map((p) => p.id), ["p2"]);
    assert.equal(visibleProfiles(profiles, null).length, 2);
    assert.deepEqual(visibleProfiles(profiles, []), []);
  });

  it("only offers a draft for a review with no draft and no reply on Google", () => {
    assert.equal(canDraft({ state: "none", googleReply: null }), true);
    assert.equal(canDraft({ state: "none", googleReply: "Thanks" }), false);
    assert.equal(canDraft({ state: "awaiting", googleReply: null }), false);
  });

  it("maps error codes to message keys", () => {
    assert.equal(inboxErrorKey("g_limite"), "g.limite");
    assert.equal(inboxErrorKey("confirmar"), "confirmar");
    assert.equal(inboxErrorKey("weird"), "other");
    assert.equal(reasonKey("interrompido"), "interrompido");
    assert.equal(reasonKey("g_recusado"), "recusado");
    assert.equal(reasonKey(null), "other");
  });
});
