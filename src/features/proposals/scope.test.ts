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
const directory = mkdtempSync(path.join(tmpdir(), "proposal-scope-"));
process.env.DATABASE_URL = `file:${path.join(directory, "proposals.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { listProposals, revokeProposalLink } = await import("./store");

describe("proposals a limited team member may see", () => {
  const ids = { account: "", north: "", south: "", fromPre: "" };

  before(async () => {
    const account = await db.account.create({ data: { name: "Agency" } });
    ids.account = account.id;
    const proposal = (prospectName: string, profileId: string | null, shareToken: string) =>
      db.proposal.create({ data: { accountId: account.id, profileId, prospectName, language: "en", findingsJson: "{}", offerJson: "{}", brandJson: "{}", shareToken } });
    ids.north = (await proposal("North bakery", "profile-north", "t".repeat(32))).id;
    ids.south = (await proposal("South bakery", "profile-south", "u".repeat(32))).id;
    ids.fromPre = (await proposal("A prospect", null, "v".repeat(32))).id;
  });

  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it("lists only proposals of the member's businesses and proposals made from a pre-analysis", async () => {
    assert.equal((await listProposals(ids.account)).length, 3);
    assert.deepEqual((await listProposals(ids.account, 100, ["profile-south"])).map((p) => p.prospectName).sort(), ["A prospect", "South bakery"]);
  });

  it("does not switch off the link of a proposal of another business", async () => {
    assert.equal(await revokeProposalLink(ids.account, ids.north, ["profile-south"]), null);
    assert.notEqual((await db.proposal.findUnique({ where: { id: ids.north } }))?.shareToken, null);
    assert.equal((await revokeProposalLink(ids.account, ids.south, ["profile-south"]))?.pagePath, null);
  });
});
