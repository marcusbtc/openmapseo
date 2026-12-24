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
const directory = mkdtempSync(path.join(tmpdir(), "health-history-"));
process.env.DATABASE_URL = `file:${path.join(directory, "history.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { rawSampleProfile } = await import("./health");
const { HISTORY_PAGE_SIZE, chartReadings, compareOptions, openView, readingHistory, storedReadingById } = await import("./history");

describe("history of the health readings", () => {
  const ids = { account: "", other: "", business: "", second: "", foreign: "", first: "", latest: "", older: "", secondReading: "", foreignReading: "" };
  const total = HISTORY_PAGE_SIZE + 5;

  before(async () => {
    const [account, other] = await Promise.all([db.account.create({ data: { name: "Agency" } }), db.account.create({ data: { name: "Other" } })]);
    ids.account = account.id;
    ids.other = other.id;
    const add = (accountId: string, name: string) => db.googleProfile.create({ data: { accountId, name, city: "Asunción", source: "busca" } });
    ids.business = (await add(account.id, "Bakery")).id;
    ids.second = (await add(account.id, "Second")).id;
    ids.foreign = (await add(other.id, "Foreign")).id;
    await db.creditBalance.create({ data: { accountId: account.id, balance: 30 } });
    const save = (accountId: string, profileId: string, n: number, profile: unknown, score = 50) =>
      db.healthReading.create({
        data: { accountId, profileId, reference: `r-${profileId}-${n}`, score, missing: 0, partial: 0, profileJson: JSON.stringify(profile), readAt: new Date(Date.UTC(2026, 0, 1 + n, 12)) },
      });
    const { services: _services, attributes: _attributes, ...older } = rawSampleProfile;
    ids.older = (await save(account.id, ids.business, 0, older, 61)).id;
    for (let n = 1; n < total; n++) {
      const row = await save(account.id, ids.business, n, { ...rawSampleProfile, photoCount: n });
      if (n === 1) ids.first = row.id;
      ids.latest = row.id;
    }
    ids.secondReading = (await save(account.id, ids.second, 1, rawSampleProfile)).id;
    ids.foreignReading = (await save(other.id, ids.foreign, 1, rawSampleProfile)).id;
  });

  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it("lists the newest readings first, a page at a time, each with what changed since the one before", async () => {
    const first = await readingHistory(ids.account, ids.business, 1);
    assert.equal(first.total, total);
    assert.equal(first.pages, 2);
    assert.equal(first.rows.length, HISTORY_PAGE_SIZE);
    assert.equal(first.rows[0].id, ids.latest);
    assert.deepEqual({ delta: first.rows[0].delta, changed: first.rows[0].changed }, { delta: 0, changed: [] });
    const last = await readingHistory(ids.account, ids.business, 2);
    assert.equal(last.rows.length, 5);
    assert.equal(last.rows.at(-1)?.id, ids.older);
    assert.deepEqual({ delta: last.rows.at(-1)?.delta, changed: last.rows.at(-1)?.changed }, { delta: null, changed: null });
    const afterOlder = last.rows.at(-2)!;
    assert.equal(afterOlder.id, ids.first);
    assert.equal(afterOlder.changed, null);
    assert.equal(typeof afterOlder.delta, "number");
  });

  it("clamps a page past the end to the last page", async () => {
    const result = await readingHistory(ids.account, ids.business, 99);
    assert.equal(result.page, 2);
    assert.equal(result.rows.length, 5);
  });

  it("opens a past reading of the business", async () => {
    const reading = await storedReadingById(ids.account, ids.business, ids.first);
    assert.equal(reading?.id, ids.first);
    assert.equal(reading?.checks.fotos, "parcial");
    const older = await storedReadingById(ids.account, ids.business, ids.older);
    assert.deepEqual(older?.missing, ["servicos", "atributos"]);
  });

  it("refuses a reading of another business or another account", async () => {
    assert.equal(await storedReadingById(ids.account, ids.business, ids.secondReading), null);
    assert.equal(await storedReadingById(ids.account, ids.business, ids.foreignReading), null);
    assert.equal(await storedReadingById(ids.other, ids.business, ids.first), null);
    assert.equal(await storedReadingById(ids.account, ids.business, "missing"), null);
  });

  it("keeps the chart and the compare choices short", async () => {
    const points = await chartReadings(ids.account, ids.business);
    assert.equal(points.length, 24);
    assert.equal(points.at(-1)?.id, ids.latest);
    assert.ok(points[0].readAt < points[1].readAt);
    const options = await compareOptions(ids.account, ids.business);
    assert.equal(options.length, total);
    assert.equal(options[0].id, ids.latest);
  });

  it("opens the reading or the comparison named in the address", async () => {
    assert.deepEqual(await openView(ids.account, ids.business, {}, ids.latest), { kind: "latest" });
    assert.deepEqual(await openView(ids.account, ids.business, { reading: ids.latest }, ids.latest), { kind: "latest" });
    const opened = await openView(ids.account, ids.business, { reading: ids.first }, ids.latest);
    assert.equal(opened.kind === "reading" && opened.reading.id, ids.first);
    const compared = await openView(ids.account, ids.business, { from: ids.latest, to: ids.first }, ids.latest);
    assert.ok(compared.kind === "compare");
    assert.equal(compared.comparison.from.id, ids.first);
    assert.equal(compared.comparison.to.id, ids.latest);
    assert.deepEqual(await openView(ids.account, ids.business, { from: ids.first, to: ids.first }, ids.latest), { kind: "same" });
  });

  it("refuses an address with a reading of another business, another account or a malformed id", async () => {
    const refused = { kind: "refused" };
    assert.deepEqual(await openView(ids.account, ids.business, { reading: ids.secondReading }, ids.latest), refused);
    assert.deepEqual(await openView(ids.account, ids.business, { reading: ids.foreignReading }, ids.latest), refused);
    assert.deepEqual(await openView(ids.account, ids.business, { from: ids.first, to: ids.foreignReading }, ids.latest), refused);
    assert.deepEqual(await openView(ids.account, ids.business, { from: ids.first }, ids.latest), refused);
    assert.deepEqual(await openView(ids.account, ids.business, { reading: [ids.first, ids.latest] }, ids.latest), refused);
    assert.deepEqual(await openView(ids.account, ids.business, { reading: "" }, ids.latest), refused);
  });

  it("opens and compares without spending credits", async () => {
    await readingHistory(ids.account, ids.business, 1);
    await storedReadingById(ids.account, ids.business, ids.first);
    await chartReadings(ids.account, ids.business);
    await openView(ids.account, ids.business, { from: ids.first, to: ids.latest }, ids.latest);
    assert.equal((await db.creditBalance.findUnique({ where: { accountId: ids.account } }))?.balance, 30);
    assert.equal(await db.creditMovement.count({ where: { accountId: ids.account } }), 0);
    assert.equal(await db.healthReading.count({ where: { accountId: ids.account } }), total + 1);
  });
});
