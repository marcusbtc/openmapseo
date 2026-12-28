import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "alert-emails-"));
process.env.DATABASE_URL = `file:${path.join(directory, "alerts.db")}`;
process.env.RESEND_API_KEY = "re_test";
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { alertEmailSpend, NO_CREDITS, sendPaidEmails } = await import("./email-charge");
const { alertPostFailed, alertRankDrop, listAlerts, saveAccountPreferences, sendTest } = await import("./service");
const { DEFAULT_PREFERENCES } = await import("./preferences");

const EMAIL = { subject: "Bad review", html: "<p>Bad review</p>", reference: "alert-1" };
const realFetch = globalThis.fetch;
let serial = 0;

beforeEach(() => {
  delete process.env.BILLING;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

async function account(balance: number, to: string[] = []) {
  serial += 1;
  const { id } = await db.account.create({ data: { name: `Alerts ${serial}` } });
  await db.creditBalance.create({ data: { accountId: id, balance } });
  await saveAccountPreferences(id, { ...DEFAULT_PREFERENCES, email: { enabled: true, to } });
  return id;
}

function mailbox(refuse: readonly string[] = []) {
  const delivered: string[] = [];
  return {
    delivered,
    deps: {
      ready: async () => true,
      send: async (to: string) => {
        if (refuse.includes(to)) throw new Error("address refused");
        delivered.push(to);
      },
    },
  };
}

function resend(): string[] {
  const delivered: string[] = [];
  globalThis.fetch = async (_input, init) => {
    delivered.push(...(JSON.parse(String(init?.body)) as { to: string[] }).to);
    return Response.json({ id: "sent" });
  };
  return delivered;
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

describe("paid alert emails", () => {
  it("charges 1 credit for each address that gets the email", async () => {
    const accountId = await account(10);
    const box = mailbox();
    const outcome = await sendPaidEmails(accountId, ["a@example.com", "b@example.com", "c@example.com"], EMAIL, box.deps);
    assert.deepEqual(outcome, { sent: 3, charged: 3, unpaid: 0, errors: [] });
    assert.equal(await balanceOf(accountId), 7);
    assert.equal(await alertEmailSpend(accountId), 3);
    const movements = await db.creditMovement.findMany({ where: { accountId } });
    assert.ok(movements.every((movement) => movement.item === "alertEmail" && !movement.reference.includes("@")));
  });

  it("gives the credit back when an address refuses the email, and goes on to the next one", async () => {
    const accountId = await account(10);
    const box = mailbox(["a@example.com"]);
    const outcome = await sendPaidEmails(accountId, ["a@example.com", "b@example.com"], EMAIL, box.deps);
    assert.deepEqual(outcome, { sent: 1, charged: 1, unpaid: 0, errors: ["a@example.com: address refused"] });
    assert.deepEqual(box.delivered, ["b@example.com"]);
    assert.equal(await balanceOf(accountId), 9);
    assert.equal(await alertEmailSpend(accountId), 1);
  });

  it("stops at the first address the balance does not cover", async () => {
    const accountId = await account(1);
    const box = mailbox();
    const outcome = await sendPaidEmails(accountId, ["a@example.com", "b@example.com", "c@example.com"], EMAIL, box.deps);
    assert.deepEqual(outcome, { sent: 1, charged: 1, unpaid: 2, errors: [NO_CREDITS] });
    assert.deepEqual(box.delivered, ["a@example.com"]);
    assert.equal(await balanceOf(accountId), 0);
  });

  it("charges nothing while email is not set up", async () => {
    const accountId = await account(5);
    const box = mailbox();
    const outcome = await sendPaidEmails(accountId, ["a@example.com"], EMAIL, { ...box.deps, ready: async () => false });
    assert.equal(outcome.sent, 0);
    assert.equal(outcome.errors.length, 1);
    assert.equal(await balanceOf(accountId), 5);
    assert.equal(await db.creditMovement.count({ where: { accountId } }), 0);
  });

  it("sends with no balance and records no movement on an install without billing", async () => {
    process.env.BILLING = "off";
    const accountId = await account(0);
    const box = mailbox();
    const outcome = await sendPaidEmails(accountId, ["a@example.com"], EMAIL, box.deps);
    assert.deepEqual(outcome, { sent: 1, charged: 0, unpaid: 0, errors: [] });
    assert.equal(await db.creditMovement.count({ where: { accountId } }), 0);
  });
});

describe("alerts that go out by email", () => {
  const failure = { postId: "post-1", title: "Sunday brunch", code: "unknown", detail: null };

  it("charges a real alert once per address and keeps it on the screen", async () => {
    const accountId = await account(5, ["a@example.com", "b@example.com"]);
    const delivered = resend();
    await alertPostFailed(accountId, failure);
    assert.deepEqual(delivered, ["a@example.com", "b@example.com"]);
    assert.equal(await balanceOf(accountId), 3);
    const [alert] = await listAlerts(accountId);
    assert.deepEqual([alert.sentVia, alert.sendError], [["email"], null]);
  });

  it("sends and charges one email for all the falling keywords of a run, even when two workers report them at once", async () => {
    const accountId = await account(10, ["a@example.com", "b@example.com"]);
    const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual" } });
    const readings = Array.from({ length: 10 }, (_, index) => ({ keyword: `word ${index}`, before: 2, now: 12 }));
    const delivered = resend();
    await Promise.all([alertRankDrop(accountId, profileId, readings), alertRankDrop(accountId, profileId, readings)]);
    assert.deepEqual(delivered, ["a@example.com", "b@example.com"]);
    assert.equal(await balanceOf(accountId), 8);
    assert.equal((await listAlerts(accountId)).length, 10);
  });

  it("keeps the alert on the screen and says why when there are no credits", async () => {
    const accountId = await account(0, ["a@example.com"]);
    const delivered = resend();
    await alertPostFailed(accountId, failure);
    assert.deepEqual(delivered, []);
    const [alert] = await listAlerts(accountId);
    assert.deepEqual([alert.sentVia, alert.sendError], [[], NO_CREDITS]);
  });

  it("shows the message of the test, as a review would show its text", async () => {
    const accountId = await account(5, ["a@example.com"]);
    let html = "";
    globalThis.fetch = async (_input, init) => {
      html = (JSON.parse(String(init?.body)) as { html: string }).html;
      return Response.json({ id: "sent" });
    };
    await sendTest(accountId);
    assert.match(html, /&quot;[^<]*Open Map SEO[^<]*&quot;<\/span>/);
  });

  it("charges the test for the one address it goes to", async () => {
    const accountId = await account(5, ["a@example.com", "b@example.com"]);
    const delivered = resend();
    assert.deepEqual(await sendTest(accountId), { channels: ["email"], errors: [], charged: 1, to: "a@example.com" });
    assert.deepEqual(delivered, ["a@example.com"]);
    assert.equal(await balanceOf(accountId), 4);
  });
});
