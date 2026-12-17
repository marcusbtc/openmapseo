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
const directory = mkdtempSync(path.join(tmpdir(), "team-"));
process.env.DATABASE_URL = `file:${path.join(directory, "team.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { updateMember, removeMember } = await import("./team");

let serial = 0;

async function accountWithTwoOwners() {
  serial += 1;
  const account = await db.account.create({ data: { name: `Agency ${serial}` } });
  const owner = (name: string) => db.user.create({ data: { accountId: account.id, name, email: `${name}-${serial}@example.com`, passwordHash: "x", role: "dono" } });
  const [first, second] = [await owner("ada"), await owner("grace")];
  return { accountId: account.id, first: first.id, second: second.id };
}

const ownerCount = (accountId: string) => db.user.count({ where: { accountId, role: "dono" } });

describe("team changes keep at least one owner", () => {
  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it("refuses one of two owners demoting each other at the same time", async () => {
    const { accountId, first, second } = await accountWithTwoOwners();
    const results = await Promise.all([updateMember(accountId, first, second, "gerente", []), updateMember(accountId, second, first, "gerente", [])]);
    assert.equal(await ownerCount(accountId), 1);
    assert.deepEqual(results.map((r) => (r.ok ? "ok" : r.codigo)).sort(), ["ok", "ultimo_dono"]);
  });

  it("refuses one of two owners removing each other at the same time", async () => {
    const { accountId, first, second } = await accountWithTwoOwners();
    const results = await Promise.all([removeMember(accountId, first, second), removeMember(accountId, second, first)]);
    assert.equal(await ownerCount(accountId), 1);
    assert.deepEqual(results.map((r) => (r.ok ? "ok" : r.codigo)).sort(), ["ok", "ultimo_dono"]);
  });
});
