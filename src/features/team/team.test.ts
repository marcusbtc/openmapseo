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
const { createInvite, openInvite, updateMember, removeMember } = await import("./team");
const { resendInvite } = await import("./invite-mail");

let serial = 0;

async function accountWithTwoOwners() {
  serial += 1;
  const account = await db.account.create({ data: { name: `Agency ${serial}` } });
  const owner = (name: string) => db.user.create({ data: { accountId: account.id, name, email: `${name}-${serial}@example.com`, passwordHash: "x", role: "dono" } });
  const [first, second] = [await owner("ada"), await owner("grace")];
  return { accountId: account.id, first: first.id, second: second.id };
}

const ownerCount = (accountId: string) => db.user.count({ where: { accountId, role: "dono" } });

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("sending an invitation again", () => {
  async function expiredInvite() {
    const { accountId, first } = await accountWithTwoOwners();
    const bakery = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "busca" } });
    const invited = await createInvite(accountId, first, `noor-${serial}@example.com`, "analista", [bakery.id]);
    assert.ok(invited.ok);
    await db.teamInvite.update({ where: { id: invited.id }, data: { expiresAt: new Date(0) } });
    return { accountId, first, bakery, invited };
  }

  it("opens a new link for the same person, role and clients and closes the old one", async () => {
    const { accountId, first, bakery, invited } = await expiredInvite();
    const again = await resendInvite(accountId, first, invited.id, (key) => key);
    assert.ok(again?.sent.ok);
    const open = await db.teamInvite.findMany({ where: { accountId } });
    assert.deepEqual(open.map((i) => [i.email, i.role, i.profilesJson]), [[again.email, "analista", JSON.stringify([bakery.id])]]);
    assert.equal(await openInvite(invited.token), null);
    assert.equal((await openInvite(again.sent.link.split("/").at(-1)!))?.papel, "analista");
  });

  it("does not touch an invitation of another account", async () => {
    const { invited } = await expiredInvite();
    const other = await accountWithTwoOwners();
    assert.equal(await resendInvite(other.accountId, other.first, invited.id, (key) => key), null);
    assert.ok(await db.teamInvite.findUnique({ where: { id: invited.id } }));
  });
});

describe("team changes keep at least one owner", () => {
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
