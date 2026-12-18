import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "leads-extension-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { readExtensionList } = await import("./extension-list");
const { listSearches, openList, readSearch, saveExtensionList } = await import("./run");

const item = { name: "Odonto Oriente", rating: 5, reviewCount: 199, category: "Dentista", address: "Av. T-63, 1", phone: "", website: "", mapsLink: "", cid: "48047445637603071", placeId: null };

let accountId = "";
let otherId = "";

before(async () => {
  accountId = (await db.account.create({ data: { name: "Leads extension bakery" } })).id;
  otherId = (await db.account.create({ data: { name: "Other account" } })).id;
  await db.leadSearch.create({ data: { accountId, key: "paid", term: "bakery", city: "Austin", country: "US", limit: 20, found: 3, refunded: 3, cost: 13, result: [] } });
  await db.leadSearch.create({ data: { accountId, key: "empty", term: "nothing", city: "Austin", country: "US", limit: 20, found: 0, refunded: 0, cost: 0, result: [] } });
});

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("a Maps list from the extension in Leads", () => {
  it("is stored once, free, and listed with its source next to paid searches", async () => {
    const list = readExtensionList({ search: "dentista goiania", items: [item, { ...item, cid: "7", name: "Sorriso", address: "Rua 2" }] });
    assert.ok(list.ok);
    const first = await saveExtensionList(accountId, list);
    const again = await saveExtensionList(accountId, list);
    assert.equal(first.repeated, false);
    assert.equal(again.repeated, true);
    assert.equal(again.id, first.id);
    const searches = await listSearches(accountId);
    assert.deepEqual(
      searches.map((s) => [s.term, s.source, s.cost, s.refunded]),
      [
        ["dentista goiania", "extension", 0, 2],
        ["bakery", "search", 13, 3],
      ],
    );
    assert.deepEqual((await readSearch(accountId, first.id))?.map((b) => b.name), ["Odonto Oriente", "Sorriso"]);
    const opened = await openList(accountId, first.id);
    assert.equal(opened?.source, "extension");
    assert.equal(opened?.term, "dentista goiania");
    assert.equal(opened?.items.length, 2);
    assert.equal(await openList(otherId, first.id), null);
    assert.equal(await openList(accountId, "missing"), null);
    const balance = await db.creditMovement.count({ where: { accountId } });
    assert.equal(balance, 0);
  });
});
