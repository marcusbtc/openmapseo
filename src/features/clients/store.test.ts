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
const directory = mkdtempSync(path.join(tmpdir(), "clients-"));
process.env.DATABASE_URL = `file:${path.join(directory, "clients.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { db } = await import("@/platform/db/db");
const { clientCards, createClient, listClients, sharedClientName, updateClient, deleteClient, shareClient, revokeClient, clientPanel } = await import("./store");
const { summaryOf } = await import("./model");

let serial = 0;

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Agency ${serial}` } });
  const one = await db.googleProfile.create({ data: { accountId: created.id, name: `Bakery ${serial}`, city: "Austin", source: "manual", ratingHundredths: 470, reviewCount: 120 } });
  const two = await db.googleProfile.create({ data: { accountId: created.id, name: `Cafe ${serial}`, city: "Dallas", source: "manual" } });
  return { accountId: created.id, one: one.id, two: two.id };
}

function points(ranks: Array<number | null>) {
  return JSON.stringify(ranks.map((rank, i) => ({ row: Math.floor(i / 3), column: i % 3, latitude: 0, longitude: 0, rank })));
}

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("clients", () => {
  it("groups locations of the account under a name and ignores profiles of another account", async () => {
    const mine = await account();
    const other = await account();
    const saved = await createClient(mine.accountId, { name: "  Smith Group ", profileIds: [mine.one, other.one, mine.two, mine.one] });
    assert.ok(saved.ok);
    assert.equal(saved.client.name, "Smith Group");
    assert.deepEqual(saved.client.locations.map((l) => l.id).sort(), [mine.one, mine.two].sort());
    assert.equal(saved.client.token, null);
    assert.deepEqual((await listClients(other.accountId)).length, 0);
  });

  it("refuses a name that is too short and a client without locations", async () => {
    const mine = await account();
    const other = await account();
    assert.deepEqual(await createClient(mine.accountId, { name: "A", profileIds: [mine.one] }), { ok: false, code: "name" });
    assert.deepEqual(await createClient(mine.accountId, { name: "Smith", profileIds: [other.one] }), { ok: false, code: "locations" });
  });

  it("changes the name and the locations only of its own clients", async () => {
    const mine = await account();
    const other = await account();
    const saved = await createClient(mine.accountId, { name: "Smith", profileIds: [mine.one] });
    assert.ok(saved.ok);
    assert.deepEqual(await updateClient(other.accountId, saved.client.id, { name: "Taken" }), { ok: false, code: "missing" });
    const changed = await updateClient(mine.accountId, saved.client.id, { name: "Smith & Co", profileIds: [mine.two] });
    assert.ok(changed.ok);
    assert.equal(changed.client.name, "Smith & Co");
    assert.deepEqual(changed.client.locations.map((l) => l.id), [mine.two]);
    assert.equal(await deleteClient(other.accountId, saved.client.id), false);
    assert.equal(await deleteClient(mine.accountId, saved.client.id), true);
    assert.deepEqual(await listClients(mine.accountId), []);
  });
});

describe("client panel link", () => {
  it("is long and random, stays the same until revoked, and a revoked link finds nothing", async () => {
    const mine = await account();
    const saved = await createClient(mine.accountId, { name: "Smith", profileIds: [mine.one] });
    assert.ok(saved.ok);
    const token = await shareClient(mine.accountId, saved.client.id);
    assert.ok(token && /^[A-Za-z0-9_-]{32,}$/.test(token));
    assert.equal(await shareClient(mine.accountId, saved.client.id), token);
    assert.ok(await clientPanel(token));
    assert.equal(await revokeClient(mine.accountId, saved.client.id), true);
    assert.equal(await clientPanel(token), null);
    assert.equal(await sharedClientName(token), null);
    const fresh = await shareClient(mine.accountId, saved.client.id);
    assert.ok(fresh && fresh !== token);
    assert.equal(await clientPanel(token), null);
    assert.ok(await clientPanel(fresh));
  });

  it("another account cannot share or revoke the client", async () => {
    const mine = await account();
    const other = await account();
    const saved = await createClient(mine.accountId, { name: "Smith", profileIds: [mine.one] });
    assert.ok(saved.ok);
    assert.equal(await shareClient(other.accountId, saved.client.id), null);
    const token = await shareClient(mine.accountId, saved.client.id);
    assert.equal(await revokeClient(other.accountId, saved.client.id), false);
    assert.ok(token && (await clientPanel(token)));
  });

  it("answers nothing for a malformed or unknown token", async () => {
    assert.equal(await clientPanel("short"), null);
    assert.equal(await clientPanel("x".repeat(32)), null);
    assert.equal(await clientPanel("../../etc/passwd"), null);
  });

  it("shows every location of the client with grid metrics, rating and the last report, and never a profile of another account", async () => {
    const mine = await account();
    const other = await account();
    const saved = await createClient(mine.accountId, { name: "Smith", profileIds: [mine.one, mine.two] });
    assert.ok(saved.ok);
    await db.agencyClientLocation.create({ data: { clientId: saved.client.id, accountId: other.accountId, profileId: other.one } });
    await db.gridReading.create({
      data: { accountId: mine.accountId, profileId: mine.one, reference: "g1", keyword: "bakery", size: 3, source: "real", pointsJson: points([1, 2, 3, 4, 5, null, 1, 1, 30]), average: 1, nearAverage: 1, inTop3: 5, inTop20: 8, total: 9, readAt: new Date("2026-12-10T10:00:00Z") },
    });
    await db.gridReading.create({
      data: { accountId: mine.accountId, profileId: mine.one, reference: "g0", keyword: "bakery", size: 3, source: "real", pointsJson: points([20, 20, 20, 20, 20, 20, 20, 20, 20]), average: 20, nearAverage: 20, inTop3: 0, inTop20: 9, total: 9, readAt: new Date("2026-11-10T10:00:00Z") },
    });
    await db.gridReading.create({
      data: { accountId: other.accountId, profileId: other.one, reference: "g2", keyword: "secret", size: 3, source: "real", pointsJson: points([1, 1, 1, 1, 1, 1, 1, 1, 1]), average: 1, nearAverage: 1, inTop3: 9, inTop20: 9, total: 9 },
    });
    await db.clientReport.create({ data: { accountId: mine.accountId, profileId: mine.one, period: "2026-11", token: "report-token-nov-abcdefghijkl", dataJson: "{}", brandJson: "{}" } });
    await db.clientReport.create({ data: { accountId: mine.accountId, profileId: mine.one, period: "2026-10", token: "report-token-oct-abcdefghijkl", dataJson: "{}", brandJson: "{}" } });
    const token = await shareClient(mine.accountId, saved.client.id);
    assert.ok(token);
    const panel = await clientPanel(token);
    assert.ok(panel);
    assert.equal(panel.accountId, mine.accountId);
    assert.equal(panel.name, "Smith");
    assert.deepEqual(panel.locations.map((l) => l.id).sort(), [mine.one, mine.two].sort());
    assert.ok(!JSON.stringify(panel).includes("secret"));
    const bakery = panel.locations.find((l) => l.id === mine.one)!;
    assert.equal(bakery.rating, 4.7);
    assert.equal(bakery.reviews, 120);
    assert.deepEqual(bakery.map, { keyword: "bakery", percent: 56, readAt: new Date("2026-12-10T10:00:00Z") });
    assert.equal(panel.open?.location.id, mine.one);
    assert.deepEqual(panel.open.maps.map((map) => [map.keyword, map.readings.map((reading) => reading.top3Percent)]), [["bakery", [56, 0]]]);
    assert.deepEqual(panel.open.report, { token: "report-token-nov-abcdefghijkl", period: "2026-11" });
    const cafe = panel.locations.find((l) => l.id === mine.two)!;
    assert.deepEqual([cafe.map, cafe.health], [null, null]);
    const chosen = await clientPanel(token, mine.two);
    assert.deepEqual([chosen?.open?.location.id, chosen?.open?.maps, chosen?.open?.report], [mine.two, [], null]);
    const foreign = await clientPanel(token, other.one);
    assert.equal(foreign?.open?.location.id, mine.one);
  });

  it("drops a location whose profile was removed from the account", async () => {
    const mine = await account();
    const saved = await createClient(mine.accountId, { name: "Smith", profileIds: [mine.one, mine.two] });
    assert.ok(saved.ok);
    await db.googleProfile.update({ where: { id: mine.two }, data: { active: false } });
    const token = await shareClient(mine.accountId, saved.client.id);
    const panel = await clientPanel(token!);
    assert.deepEqual(panel?.locations.map((l) => l.id), [mine.one]);
  });
});

describe("client panel contacts", () => {
  it("counts the Google contacts of the open location only", async () => {
    const mine = await account();
    await db.googleProfile.update({ where: { id: mine.one }, data: { googleLocation: "accounts/1/locations/one" } });
    await db.googleProfile.update({ where: { id: mine.two }, data: { googleLocation: "accounts/1/locations/two" } });
    await db.insightsDay.create({ data: { accountId: mine.accountId, location: "accounts/1/locations/one", day: "2026-12-20", calls: 3, directions: 2 } });
    await db.insightsDay.create({ data: { accountId: mine.accountId, location: "accounts/1/locations/two", day: "2026-12-20", calls: 40 } });
    const saved = await createClient(mine.accountId, { name: "Smith", profileIds: [mine.one, mine.two] });
    assert.ok(saved.ok);
    const token = await shareClient(mine.accountId, saved.client.id);
    assert.equal((await clientPanel(token, mine.one))?.open?.performance?.contacts.total, 5);
    assert.equal((await clientPanel(token, mine.two))?.open?.performance?.contacts.total, 40);
  });
});

describe("client cards", () => {
  it("shows the newest map and the average scores of each client, without readings of another account", async () => {
    const mine = await account();
    const other = await account();
    const reading = (accountId: string, profileId: string, reference: string, keyword: string, ranks: number[], day: string) =>
      db.gridReading.create({ data: { accountId, profileId, reference, keyword, size: 3, source: "real", pointsJson: points(ranks), average: 1, nearAverage: 1, inTop3: 1, inTop20: 9, total: 9, readAt: new Date(`${day}T10:00:00Z`) } });
    await reading(mine.accountId, mine.one, "c1", "bakery", [1, 1, 1, 9, 9, 9, 9, 9, 9], "2026-12-01");
    await reading(mine.accountId, mine.two, "c2", "cafe", [1, 1, 1, 1, 1, 1, 1, 1, 1], "2026-12-05");
    await reading(other.accountId, other.one, "c3", "secret", [1, 1, 1, 1, 1, 1, 1, 1, 1], "2026-12-09");
    const both = await createClient(mine.accountId, { name: "Both", profileIds: [mine.one, mine.two] });
    const single = await createClient(mine.accountId, { name: "Single", profileIds: [mine.one] });
    assert.ok(both.ok && single.ok);
    const cards = await clientCards(mine.accountId);
    assert.deepEqual(cards.map(({ client, summary, map }) => [client.name, summary.rating, summary.reviews, map?.keyword, map?.readings[0].top3Percent]), [["Both", 4.7, 120, "cafe", 100], ["Single", 4.7, 120, "bakery", 33]]);
  });

  it("weighs the rating by the number of reviews and leaves out what was not read", () => {
    assert.deepEqual(summaryOf([{ health: 80, rating: 5, reviews: 10 }, { health: 91, rating: 4, reviews: 90 }, { health: null, rating: null, reviews: null }]), { health: 86, rating: 4.1, reviews: 100 });
    assert.deepEqual(summaryOf([]), { health: null, rating: null, reviews: 0 });
  });
});
