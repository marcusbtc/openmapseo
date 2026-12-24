import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { bakery, fakeGoogle } from "./listing-world";

const requestStub = new URL("../../features/account-api/request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "listing-saved-"));
process.env.DATABASE_URL = `file:${path.join(directory, "saved.db")}`;
process.env.APP_SECRET = "s".repeat(40);
for (const name of ["BILLING", "CREDIT_DISCOUNT_PERCENT", "CREDIT_DISCOUNT_UNTIL", "GOOGLE_BUSINESS_INFO_API_URL"]) delete process.env[name];
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

let google = fakeGoogle({});
type Hook = { when: (method: string, address: string) => boolean; run: () => Promise<Response | null> };
let hook: Hook | null = null;
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const address = String(url instanceof Request ? url.url : url);
  const armed = hook;
  if (armed && armed.when(init?.method ?? "GET", address)) {
    hook = null;
    const answer = await armed.run();
    if (answer) return answer;
  }
  return google.handler(address, init);
}) as typeof fetch;

const afterTheWrite = (run: Hook["run"]): Hook => ({ when: (method, address) => method === "GET" && google.patches().length > 0 && address.includes("locations/333"), run });

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const listing = await import("./google-listing");
const { enableProtection } = await import("@/features/profile-protection/service");
const { checkProtection } = await import("@/features/profile-protection/checks");
const { liveDeps } = await import("@/features/profile-protection/deps");
const { readApproved } = await import("@/features/profile-protection/model");
const { watchAccount } = await import("@/features/alerts/service");
const { applyProfileEdit, liveEditDeps } = await import("@/features/profile-edit/service");

type Notice = Parameters<ReturnType<typeof liveDeps>["notify"]>[1][number];

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

const CONNECTED = "accounts/111/locations/222";
const SECOND = "accounts/111/locations/333";

async function world() {
  google = fakeGoogle({ "222": bakery("222", "Centro Bakery"), "333": bakery("333", "Norte Bakery") });
  const account = await db.account.create({ data: { name: "Bakeries" } });
  await db.creditBalance.create({ data: { accountId: account.id, balance: 1000 } });
  await db.connectedAccount.create({
    data: { accountId: account.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret(`ya29.test-token-${account.id}`), externalAccountId: CONNECTED, displayName: "Centro Bakery", validatedAt: new Date() },
  });
  const add = (name: string, googleLocation: string, favorite = false) => db.googleProfile.create({ data: { accountId: account.id, name, source: "google_empresa", googleLocation, favorite } });
  const main = await add("Centro Bakery", CONNECTED, true);
  const second = await add("Norte Bakery", SECOND);
  return { accountId: account.id, main, second: { id: second.id, name: second.name, googleLocation: second.googleLocation } };
}

function protectionDeps(notices: Notice[]) {
  return { ...liveDeps(), async notify(_accountId: string, found: Notice[]) {
    notices.push(...found);
  } };
}

async function protect(accountId: string, profileId: string, autoRestore: boolean, notices: Notice[] = []) {
  const on = await enableProtection(accountId, profileId, { autoRestore }, protectionDeps(notices));
  assert.equal(on.ok, true);
  const row = await db.profileProtection.findUniqueOrThrow({ where: { accountId_profileId: { accountId, profileId } } });
  return { id: row.id, approved: () => db.profileProtection.findUniqueOrThrow({ where: { id: row.id } }).then((r) => readApproved(r.approvedJson)) };
}

async function sendDescription(accountId: string, business: { id: string; name: string; googleLocation: string | null }, text: string) {
  const preview = listing.prepareListing(accountId, business, { descricao: text });
  assert.ok(preview.ok);
  return listing.saveListing(accountId, business, "en", { input: preview.edit, assinatura: preview.assinatura, confirmed: true, local: business.googleLocation });
}

function outside(id: string, change: Record<string, unknown>) {
  Object.assign(google.state.locations[id]!, change);
}

const listingAlerts = (accountId: string, profileId: string) => db.profileAlert.findMany({ where: { accountId, profileId, type: "ficha" } });

describe("an edit saved through the app with protection on", () => {
  it("becomes the approved version of the fields it changed, so protection neither reports nor restores it", async () => {
    const { accountId, second } = await world();
    const notices: Notice[] = [];
    const protection = await protect(accountId, second.id, true, notices);
    const before = await protection.approved();
    assert.equal((await sendDescription(accountId, second, "Norte opens at six.")).ok, true);
    const approved = await protection.approved();
    assert.equal(approved.description, "Norte opens at six.");
    assert.deepEqual({ ...approved, description: before.description }, before);
    const summary = await checkProtection(protection.id, protectionDeps(notices));
    assert.equal(summary.checked, true);
    assert.equal(summary.changes, 0);
    assert.equal(summary.restored, 0);
    assert.equal(google.patches().length, 1);
    assert.equal((google.state.locations["333"]!.profile as { description: string }).description, "Norte opens at six.");
    assert.deepEqual(notices, []);
  });

  it("closes an open report of the same field, and leaves other fields as they were", async () => {
    const { accountId, second } = await world();
    const protection = await protect(accountId, second.id, false);
    outside("333", { profile: { description: "Written by someone else." }, title: "Norte Bakery and Cafe" });
    assert.equal((await checkProtection(protection.id, protectionDeps([]))).changes, 2);
    assert.equal((await sendDescription(accountId, second, "Norte opens at six.")).ok, true);
    const open = await db.profileChange.findMany({ where: { protectionId: protection.id, status: "open" }, select: { field: true } });
    assert.deepEqual(
      open.map((c) => c.field),
      ["title"],
    );
    assert.equal((await protection.approved()).title, "Norte Bakery");
  });

  it("keeps the approved version when Google refuses the edit", async () => {
    const { accountId, second } = await world();
    const protection = await protect(accountId, second.id, false);
    const before = await protection.approved();
    google.state.failPatch = { status: 400, body: { error: { message: "Bad description." } } };
    assert.equal((await sendDescription(accountId, second, "Norte opens at six.")).ok, false);
    assert.deepEqual(await protection.approved(), before);
  });

  it("is not undone by a protection check that runs between the write and the read after it", async () => {
    const { accountId, second } = await world();
    const notices: Notice[] = [];
    const protection = await protect(accountId, second.id, true, notices);
    hook = afterTheWrite(async () => {
      await checkProtection(protection.id, protectionDeps(notices));
      return null;
    });
    assert.equal((await sendDescription(accountId, second, "Norte opens at six.")).ok, true);
    assert.equal(hook, null);
    assert.equal((google.state.locations["333"]!.profile as { description: string }).description, "Norte opens at six.");
    assert.deepEqual(notices, []);
  });

  it("counts as saved when Google took the write and only the read after it failed", async () => {
    const { accountId, second } = await world();
    const notices: Notice[] = [];
    const protection = await protect(accountId, second.id, true, notices);
    hook = afterTheWrite(async () => new Response(JSON.stringify({ error: { message: "backend error" } }), { status: 503 }));
    const saved = await sendDescription(accountId, second, "Norte opens at six.");
    assert.equal(hook, null);
    assert.equal(saved.ok && saved.ficha.descricao, "Norte opens at six.");
    assert.equal((await protection.approved()).description, "Norte opens at six.");
    assert.equal((await checkProtection(protection.id, protectionDeps(notices))).changes, 0);
    assert.equal((google.state.locations["333"]!.profile as { description: string }).description, "Norte opens at six.");
    assert.deepEqual(notices, []);
  });

  it("gives back only what this edit approved when Google refuses it", async () => {
    const { accountId, second } = await world();
    const protection = await protect(accountId, second.id, false);
    const before = await protection.approved();
    hook = {
      when: (method) => method === "PATCH",
      run: async () => {
        const approved = await protection.approved();
        await db.profileProtection.update({ where: { id: protection.id }, data: { approvedJson: JSON.stringify({ ...approved, description: "Kept by the owner." }) } });
        return new Response(JSON.stringify({ error: { message: "Bad description." } }), { status: 400 });
      },
    };
    assert.equal((await sendDescription(accountId, second, "Norte opens at six.")).ok, false);
    assert.equal(hook, null);
    assert.deepEqual(await protection.approved(), { ...before, description: "Kept by the owner." });
  });
});

describe("listing alerts after an edit", () => {
  it("do not fire for edits made through the app, and still fire for a change made elsewhere", async () => {
    const { accountId, second } = await world();
    await watchAccount(accountId);
    assert.equal((await sendDescription(accountId, second, "Norte opens at six.")).ok, true);
    const edited = await applyProfileEdit(accountId, second.id, { phone: "(11) 5000-2000" }, { label: "Owner", via: "app" }, liveEditDeps());
    assert.equal(edited.ok, true);
    await watchAccount(accountId);
    assert.deepEqual(await listingAlerts(accountId, second.id), []);
    outside("333", { websiteUri: "https://someone-else.example" });
    await watchAccount(accountId);
    const alerts = await listingAlerts(accountId, second.id);
    assert.equal(alerts.length, 1);
    assert.deepEqual(
      (JSON.parse(alerts[0]!.detailJson) as { changes: Array<{ field: string }> }).changes.map((c) => c.field),
      ["site"],
    );
  });

  it("do not report again a change that protection already reported, and still fire for an unprotected business", async () => {
    const { accountId, main, second } = await world();
    const notices: Notice[] = [];
    const protection = await protect(accountId, second.id, false, notices);
    await watchAccount(accountId);
    outside("333", { title: "Norte Bakery and Cafe" });
    outside("222", { title: "Centro Bakery and Cafe" });
    await checkProtection(protection.id, protectionDeps(notices));
    assert.deepEqual(
      notices.map((n) => [n.kind, n.fields]),
      [["changed", ["title"]]],
    );
    await watchAccount(accountId);
    assert.deepEqual(await listingAlerts(accountId, second.id), []);
    assert.equal((await listingAlerts(accountId, main.id)).length, 1);
  });
});
