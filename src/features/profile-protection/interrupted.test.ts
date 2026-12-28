import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "protection-interrupted-"));
process.env.DATABASE_URL = `file:${path.join(directory, "protection.db")}`;
process.env.APP_SECRET = "s".repeat(40);
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const { checkProtection } = await import("./checks");
const { listChanges } = await import("./overview");
const service = await import("./service");

type Deps = import("./deps").ProtectionDeps;
type Client = import("@/platform/google-business/location-fields-api").LocationFieldsClient;

after(() => rmSync(directory, { recursive: true, force: true }));

const APPROVED = "https://bella.example";
const CHANGED = "https://someone-else.example";
const MINUTE = 60_000;
let serial = 0;

async function protectedListing() {
  serial += 1;
  const { id: accountId } = await db.account.create({ data: { name: `Interrupted ${serial}` } });
  await db.creditBalance.create({ data: { accountId, balance: 100 } });
  await db.connectedAccount.create({
    data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.protection-test-token-0000000000"), externalAccountId: "accounts/111/locations/222", displayName: "Padaria Bella", validatedAt: new Date() },
  });
  const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Padaria Bella", source: "google_empresa", googleLocation: "accounts/111/locations/222", favorite: true } });
  const listing = { website: APPROVED, writes: 0, duringRead: async () => {} };
  const client = {
    read: async () => {
      const { website } = listing;
      await listing.duringRead();
      return { values: { website }, google: {}, googleFields: [], pendingFields: [], attributesRead: false };
    },
    write: async (_field: string, value: unknown) => {
      listing.website = String(value);
      listing.writes += 1;
    },
  } as unknown as Client;
  const deps: Deps = { now: () => new Date(), google: (_accountId, _location, run) => run(client), notify: async () => {} };
  assert.ok((await service.enableProtection(accountId, profileId, { autoRestore: false }, deps)).ok);
  const { id: protectionId } = await db.profileProtection.findFirstOrThrow({ where: { accountId } });
  return { accountId, profileId, protectionId, listing, deps };
}

async function interruptedChange(status: "restoring" | "keeping", options: { minutesAgo: number; autoRestore: boolean }) {
  const { accountId, profileId, protectionId, listing, deps } = await protectedListing();
  listing.website = CHANGED;
  await checkProtection(protectionId, deps);
  const { id: changeId } = await db.profileChange.findFirstOrThrow({ where: { accountId } });
  await db.profileProtection.update({ where: { id: protectionId }, data: { autoRestore: options.autoRestore } });
  await db.profileChange.update({ where: { id: changeId }, data: { status, attempts: 1, updatedAt: new Date(Date.now() - options.minutesAgo * MINUTE) } });
  const approvedWebsite = async () => (JSON.parse((await db.profileProtection.findUniqueOrThrow({ where: { id: protectionId } })).approvedJson) as { website: string }).website;
  const statusNow = async () => (await db.profileChange.findUniqueOrThrow({ where: { id: changeId } })).status;
  return { accountId, profileId, protectionId, changeId, listing, deps, approvedWebsite, statusNow };
}

describe("profile protection: a restore or a keep that stopped before it ended", () => {
  it("restores the field in the next check", async () => {
    const { protectionId, listing, deps, statusNow } = await interruptedChange("restoring", { minutesAgo: 11, autoRestore: true });
    assert.equal((await checkProtection(protectionId, deps)).restored, 1);
    assert.equal(listing.website, APPROVED);
    assert.equal(await statusNow(), "restored");
  });

  it("shows it as failed, and lets the owner restore it without waiting for a check", async () => {
    const { accountId, profileId, changeId, listing, deps } = await interruptedChange("restoring", { minutesAgo: 11, autoRestore: false });
    const [shown] = await listChanges(accountId, { profileId, open: true });
    assert.deepEqual([shown?.status, shown?.errorCode], ["failed", "interrupted"]);
    assert.deepEqual(await service.restoreChange(accountId, changeId, "owner", deps), { ok: true, status: "restored", patched: true });
    assert.equal(listing.website, APPROVED);
  });

  it("lets the owner keep the change after a keep that stopped", async () => {
    const { accountId, changeId, deps, approvedWebsite } = await interruptedChange("keeping", { minutesAgo: 11, autoRestore: false });
    assert.deepEqual(await service.keepChange(accountId, changeId, "owner", deps), { ok: true, status: "kept", patched: false });
    assert.equal(await approvedWebsite(), CHANGED);
  });

  it("does not touch a restore that may still be running", async () => {
    const { accountId, profileId, protectionId, changeId, listing, deps, statusNow } = await interruptedChange("restoring", { minutesAgo: 5, autoRestore: true });
    assert.deepEqual(await service.restoreChange(accountId, changeId, "owner", deps), { ok: false, code: "busy" });
    await checkProtection(protectionId, deps);
    assert.equal(listing.writes, 0);
    assert.equal(await statusNow(), "restoring");
    assert.equal((await listChanges(accountId, { profileId, open: true }))[0]?.status, "restoring");
  });

  it("finishes a keep in the next check, so automatic restore does not undo what the owner accepted", async () => {
    const { protectionId, listing, deps, approvedWebsite, statusNow } = await interruptedChange("keeping", { minutesAgo: 11, autoRestore: true });
    await checkProtection(protectionId, deps);
    assert.equal(await statusNow(), "kept");
    assert.equal(await approvedWebsite(), CHANGED);
    assert.equal(listing.writes, 0);
  });

  it("does not approve the value of an old keep when the listing has another one now", async () => {
    const { protectionId, listing, deps, approvedWebsite, statusNow } = await interruptedChange("keeping", { minutesAgo: 11, autoRestore: false });
    listing.website = "https://third.example";
    await checkProtection(protectionId, deps);
    assert.equal(await approvedWebsite(), APPROVED);
    assert.equal(await statusNow(), "open");
  });
});

describe("profile protection: one check at a time", () => {
  it("does not start a second check when the owner turns it off and on during the first", async () => {
    const { accountId, profileId, protectionId, listing, deps } = await protectedListing();
    listing.website = CHANGED;
    const second: boolean[] = [];
    listing.duringRead = async () => {
      listing.duringRead = async () => {};
      await service.disableProtection(accountId, profileId);
      listing.website = APPROVED;
      assert.ok((await service.enableProtection(accountId, profileId, { autoRestore: false }, deps)).ok);
      listing.website = CHANGED;
      second.push((await checkProtection(protectionId, deps)).checked);
    };
    await checkProtection(protectionId, deps);
    assert.deepEqual(second, [false]);
    assert.equal(await db.profileChange.count({ where: { protectionId, status: "open" } }), 1);
  });

  it("lets the next check start after one that was turned off in the middle or that failed", async () => {
    const { accountId, profileId, protectionId, listing, deps } = await protectedListing();
    listing.duringRead = async () => void (await service.disableProtection(accountId, profileId));
    await checkProtection(protectionId, deps);
    listing.duringRead = async () => {};
    assert.ok((await service.enableProtection(accountId, profileId, { autoRestore: false }, deps)).ok);
    listing.website = CHANGED;
    await assert.rejects(checkProtection(protectionId, { ...deps, notify: async () => Promise.reject(new Error("no mail")) }), /no mail/);
    assert.equal((await checkProtection(protectionId, deps)).checked, true);
  });
});
