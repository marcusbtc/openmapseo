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
const directory = mkdtempSync(path.join(tmpdir(), "credit-history-"));
process.env.DATABASE_URL = `file:${path.join(directory, "credits.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { listCreditMovements, creditMovementsCsv, readCreditUsage } = await import("./store");

let accountId = "";
let bakery = "";
let other = "";
const NOW = new Date("2027-02-10T12:00:00Z");

before(async () => {
  const account = await db.account.create({ data: { name: "Agency" } });
  accountId = account.id;
  bakery = (await db.googleProfile.create({ data: { accountId, name: "Bakery Bella", source: "google_empresa" } })).id;
  other = (await db.googleProfile.create({ data: { accountId, name: "Old shop", source: "google_empresa", active: false } })).id;
  const stranger = await db.account.create({ data: { name: "Someone else" } });
  await db.creditBalance.create({ data: { accountId, balance: 61 } });
  const rows: Array<[string, number, string, string, number, string]> = [
    ["recarga", 100, "payg", "recarga:t1", 100, "2026-12-31T23:30:00Z"],
    ["gasto", -12, "gradePonto", `grade:${bakery}:run1:1`, 88, "2027-01-05T10:00:00Z"],
    ["reembolso", 4, "gradePonto", `reembolso:grade:${bakery}:run1:1`, 92, "2027-01-05T10:05:00Z"],
    ["gasto", -30, "protecaoMes", `protection:${other}:2027-01-20T00:00:00.000Z`, 62, "2027-01-20T00:00:00Z"],
    ["gasto", -1, "motor:avaliacoes", "motor:avaliacoes:place:x", 61, "2027-02-01T02:30:00Z"],
  ];
  for (const [type, credits, item, reference, balanceAfter, at] of rows) {
    await db.creditMovement.create({ data: { accountId, type, credits, item, reference, balanceAfter, createdAt: new Date(at) } });
  }
  await db.creditMovement.create({ data: { accountId: stranger.id, type: "gasto", credits: -5, item: "saude", reference: "x", balanceAfter: 0, createdAt: new Date("2027-01-06T00:00:00Z") } });
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const query = (q: Partial<Parameters<typeof listCreditMovements>[1]> = {}) => listCreditMovements(accountId, { type: null, month: null, timeZone: "UTC", offset: 0, limit: 25, now: NOW, ...q });

describe("credit history", () => {
  it("lists only this account's movements, newest first, with the balance after each and the profile when the movement names one", async () => {
    const page = await query();
    assert.equal(page.total, 5);
    assert.equal(page.balance, 61);
    assert.deepEqual(
      page.movements.map((m) => [m.type, m.label, m.credits, m.balanceAfter, m.profile?.name ?? null]),
      [
        ["spend", "reviewsAnalysis", -1, 61, null],
        ["spend", "protectionMonth", -30, 62, "Old shop"],
        ["refund", "gridPoint", 4, 92, "Bakery Bella"],
        ["spend", "gridPoint", -12, 88, "Bakery Bella"],
        ["top_up", "payAsYouGo", 100, 100, null],
      ],
    );
    assert.equal(page.movements[3]!.item, "gridPoint");
    assert.deepEqual(page.months, ["2027-02", "2027-01", "2026-12"]);
  });

  it("filters by type", async () => {
    const spent = await query({ type: "spend" });
    assert.equal(spent.total, 3);
    assert.ok(spent.movements.every((m) => m.type === "spend"));
    assert.equal((await query({ type: "top_up" })).total, 1);
    assert.equal((await query({ type: "other" })).total, 0);
  });

  it("filters by month in the user's time zone", async () => {
    assert.equal((await query({ month: "2027-01" })).total, 3);
    const saoPaulo = await query({ month: "2027-01", timeZone: "America/Sao_Paulo" });
    assert.deepEqual(saoPaulo.movements.map((m) => m.credits), [-1, -30, 4, -12]);
    assert.deepEqual(saoPaulo.months, ["2027-02", "2027-01", "2026-12"]);
    assert.equal((await query({ month: "2026-12", timeZone: "America/Sao_Paulo" })).total, 1);
  });

  it("pages through the list", async () => {
    const first = await query({ limit: 2 });
    const second = await query({ limit: 2, offset: 2 });
    const third = await query({ limit: 2, offset: 4 });
    assert.deepEqual([first.movements.length, second.movements.length, third.movements.length], [2, 2, 1]);
    assert.equal(new Set([...first.movements, ...second.movements, ...third.movements].map((m) => m.id)).size, 5);
  });

  it("exports the filtered movements as CSV with translated labels", async () => {
    const csv = await creditMovementsCsv(accountId, { type: "spend", month: null, timeZone: "UTC" }, { header: { date: "Date", type: "Type", what: "What", profile: "Profile", credits: "Credits", balanceAfter: "Balance after", typeCode: "Type code" }, label: (key) => `L:${key}`, type: (type) => `T:${type}` });
    const lines = csv.trim().split("\r\n");
    assert.equal(lines.length, 4);
    assert.equal(lines[0], "Date,Type,What,Profile,Credits,Balance after,Type code");
    assert.equal(lines[1], "2027-02-01T02:30:00+00:00,T:spend,L:reviewsAnalysis,,-1,61,spend");
    assert.equal(lines[3], "2027-01-05T10:00:00+00:00,T:spend,L:gridPoint,Bakery Bella,-12,88,spend");
  });

  it("reads the usage of the last 30 days of this account alone", async () => {
    const usage = await readCreditUsage(accountId, NOW);
    assert.equal(usage.total, 31);
    assert.deepEqual(usage.items, [{ label: "protectionMonth", credits: 30 }, { label: "reviewsAnalysis", credits: 1 }]);
  });
});
