import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { bakery, fakeGoogle } from "@/platform/google-business/listing-world";

const requestStub = new URL("../account-api/request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "protected-listing-"));
process.env.DATABASE_URL = `file:${path.join(directory, "watch.db")}`;
process.env.APP_SECRET = "s".repeat(40);
for (const name of ["BILLING", "CREDIT_DISCOUNT_PERCENT", "CREDIT_DISCOUNT_UNTIL", "GOOGLE_BUSINESS_INFO_API_URL"]) delete process.env[name];
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

let google = fakeGoogle({});
globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => google.handler(String(url instanceof Request ? url.url : url), init)) as typeof fetch;

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const { enableProtection, disableProtection } = await import("@/features/profile-protection/service");
const { checkProtection } = await import("@/features/profile-protection/checks");
const { liveDeps } = await import("@/features/profile-protection/deps");
const { applyProfileEdit, liveEditDeps } = await import("@/features/profile-edit/service");
const { watchAccount } = await import("./service");

type Notice = Parameters<ReturnType<typeof liveDeps>["notify"]>[1][number];

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

async function world() {
  google = fakeGoogle({ "333": bakery("333", "Norte Bakery") });
  const account = await db.account.create({ data: { name: "Bakery" } });
  await db.creditBalance.create({ data: { accountId: account.id, balance: 1000 } });
  await db.connectedAccount.create({
    data: { accountId: account.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret(`ya29.test-token-${account.id}`), externalAccountId: "accounts/111/locations/333", displayName: "Norte Bakery", validatedAt: new Date() },
  });
  const profile = await db.googleProfile.create({ data: { accountId: account.id, name: "Norte Bakery", source: "google_empresa", googleLocation: "accounts/111/locations/333", favorite: true } });
  return { accountId: account.id, profileId: profile.id };
}

const deps = (notices: Notice[]) => ({ ...liveDeps(), async notify(_accountId: string, found: Notice[]) {
  notices.push(...found);
} });

async function protect(accountId: string, profileId: string, notices: Notice[]) {
  assert.equal((await enableProtection(accountId, profileId, { autoRestore: false }, deps(notices))).ok, true);
  return (await db.profileProtection.findUniqueOrThrow({ where: { accountId_profileId: { accountId, profileId } } })).id;
}

const outside = (change: Record<string, unknown>) => Object.assign(google.state.locations["333"]!, change);

async function alertedFields(accountId: string, profileId: string): Promise<string[][]> {
  const rows = await db.profileAlert.findMany({ where: { accountId, profileId, type: "ficha" }, orderBy: { createdAt: "asc" } });
  return rows.map((r) => ((JSON.parse(r.detailJson) as { changes?: Array<{ field: string }> }).changes ?? []).map((c) => c.field));
}

async function stored(accountId: string, profileId: string): Promise<Record<string, unknown>> {
  const row = await db.profileWatch.findUniqueOrThrow({ where: { accountId_profileId: { accountId, profileId } } });
  return JSON.parse(row.profileCardJson) as Record<string, unknown>;
}

describe("listing alerts while protection is on", () => {
  it("wait for protection to check, then stay quiet when protection reported the change", async () => {
    const { accountId, profileId } = await world();
    const notices: Notice[] = [];
    const protectionId = await protect(accountId, profileId, notices);
    await watchAccount(accountId);
    outside({ phoneNumbers: { primaryPhone: "(11) 9999-0000" } });
    await watchAccount(accountId);
    assert.deepEqual(await alertedFields(accountId, profileId), []);
    assert.equal((await stored(accountId, profileId)).phone, "(11) 4000-1000");
    await checkProtection(protectionId, deps(notices));
    await watchAccount(accountId);
    await watchAccount(accountId);
    assert.deepEqual(
      notices.map((n) => [n.kind, n.fields]),
      [["changed", ["phone"]]],
    );
    assert.deepEqual(await alertedFields(accountId, profileId), []);
    assert.equal((await stored(accountId, profileId)).phone, "(11) 9999-0000");
  });

  it("report a held change once when protection is turned off", async () => {
    const { accountId, profileId } = await world();
    await protect(accountId, profileId, []);
    await watchAccount(accountId);
    outside({ phoneNumbers: { primaryPhone: "(11) 9999-0000" } });
    await watchAccount(accountId);
    assert.equal((await disableProtection(accountId, profileId)).ok, true);
    await watchAccount(accountId);
    await watchAccount(accountId);
    assert.deepEqual(await alertedFields(accountId, profileId), [["phone"]]);
  });

  it("report a held change when protection pauses for lack of credits", async () => {
    const { accountId, profileId } = await world();
    const notices: Notice[] = [];
    const protectionId = await protect(accountId, profileId, notices);
    await watchAccount(accountId);
    outside({ title: "Norte Bakery Closed" });
    await watchAccount(accountId);
    await db.profileProtection.update({ where: { id: protectionId }, data: { paidThrough: new Date(Date.now() - 1000) } });
    await db.creditBalance.update({ where: { accountId }, data: { balance: 0 } });
    assert.equal((await checkProtection(protectionId, deps(notices))).paused, true);
    await watchAccount(accountId);
    assert.deepEqual(await alertedFields(accountId, profileId), [["title"]]);
  });

  it("report a change made before protection was turned on, which protection takes as approved", async () => {
    const { accountId, profileId } = await world();
    await watchAccount(accountId);
    outside({ websiteUri: "https://someone-else.example" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await protect(accountId, profileId, []);
    await watchAccount(accountId);
    assert.deepEqual(await alertedFields(accountId, profileId), [["site"]]);
  });
});

describe("listing alerts for categories", () => {
  it("do not fire when a category saved without its display name gets its name on Google", async () => {
    const { accountId, profileId } = await world();
    await watchAccount(accountId);
    const edited = await applyProfileEdit(accountId, profileId, { primaryCategory: "gcid:cafe" }, { label: "Key", via: "api" }, liveEditDeps());
    assert.equal(edited.ok, true);
    (google.state.locations["333"]!.categories as { primaryCategory: Record<string, unknown> }).primaryCategory.displayName = "Cafe";
    await watchAccount(accountId);
    assert.deepEqual(await alertedFields(accountId, profileId), []);
    (google.state.locations["333"]!.categories as { primaryCategory: Record<string, unknown> }).primaryCategory = { name: "categories/gcid:bakery", displayName: "Bakery" };
    await watchAccount(accountId);
    assert.deepEqual(await alertedFields(accountId, profileId), [["category"]]);
  });
});
