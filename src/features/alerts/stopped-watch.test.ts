import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.APP_SECRET = "alerts-test-secret-0123456789abcdef";
process.env.RESEND_API_KEY = "re_test";

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const { alertProtection, listAlerts, watchAccount, watchAll } = await import("./service");

const START = new Date();
const minutes = (n: number) => new Date(START.getTime() + n * 60_000);
const google = { title: "Bakery" };
let emails: string[] = [];
let sendEmail: () => Promise<Response>;

globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.includes("api.resend.com")) {
    emails.push(String([JSON.parse(String(init?.body)).to].flat()[0]));
    return sendEmail();
  }
  if (url.includes("/reviews")) return Response.json({ reviews: [], totalReviewCount: 0 });
  if (url.includes("VoiceOfMerchantState")) return Response.json({ hasVoiceOfMerchant: true });
  return Response.json({ name: "locations/1", title: google.title, openInfo: { status: "OPEN" }, metadata: {} });
};

async function watched() {
  const { id: accountId } = await db.account.create({ data: { name: "Watched" } });
  await db.creditBalance.create({ data: { accountId, balance: 100 } });
  await db.user.create({ data: { accountId, name: "Ana", email: `${accountId}@example.com` } });
  await db.connectedAccount.create({ data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.test-token-0000000000"), externalAccountId: "accounts/1/locations/1", displayName: "Bakery", validatedAt: START } });
  await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual", googleLocation: "accounts/1/locations/1" } });
  await watchAccount(accountId, START);
  google.title = "Changed by someone";
  return accountId;
}

beforeEach(async () => {
  google.title = "Bakery";
  emails = [];
  sendEmail = async () => Response.json({ id: "1" });
  await db.account.deleteMany({});
});

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("a check of the listing that stops halfway", () => {
  it("finds the change again when the alert could not be stored", async () => {
    const accountId = await watched();
    await db.$executeRawUnsafe("CREATE TRIGGER stop_alerts BEFORE INSERT ON alertas_perfil BEGIN SELECT RAISE(ABORT, 'stopped'); END");
    await assert.rejects(watchAccount(accountId, minutes(1)));
    await db.$executeRawUnsafe("DROP TRIGGER stop_alerts");
    assert.deepEqual([(await watchAccount(accountId, minutes(2))).newAlerts, emails.length], [1, 1]);
    assert.equal((await watchAccount(accountId, minutes(3))).newAlerts, 0);
  });

  it("emails a stored alert half an hour later, once, and charges one email", async () => {
    const accountId = await watched();
    let started = () => {};
    const sending = new Promise<void>((resolve) => void (started = resolve));
    sendEmail = () => {
      started();
      return new Promise(() => {});
    };
    void watchAccount(accountId, minutes(1));
    await sending;
    emails = [];
    sendEmail = async () => Response.json({ id: "1" });
    await watchAccount(accountId, minutes(10));
    assert.equal(emails.length, 0);
    await watchAccount(accountId, minutes(40));
    await watchAccount(accountId, minutes(80));
    assert.deepEqual(emails, [`${accountId}@example.com`]);
    assert.deepEqual((await listAlerts(accountId)).map((alert) => alert.sentVia), [["email"]]);
    const spent = await db.creditMovement.count({ where: { accountId, item: "alertEmail" } });
    assert.equal(spent, 1);
  });

  it("reaches an account that lost its Google connection, and leaves alone an alert that nobody receives", async () => {
    const accountId = await watched();
    const stored = { accountId, severity: "atencao", type: "post_failed", title: "A post was not published", detailJson: '{"cut', createdAt: new Date(Date.now() - 3_600_000) };
    await db.connectedAccount.deleteMany({ where: { accountId } });
    await db.profileAlert.create({ data: { ...stored, key: "waiting" } });
    await watchAll();
    assert.deepEqual(emails, [`${accountId}@example.com`]);
    await db.user.updateMany({ where: { accountId }, data: { emailNotifications: false } });
    await db.profileAlert.create({ data: { ...stored, key: "nobody" } });
    await watchAll();
    await db.user.updateMany({ where: { accountId }, data: { emailNotifications: true } });
    await watchAll();
    assert.equal(emails.length, 1);
    assert.deepEqual((await listAlerts(accountId)).map((alert) => alert.sentVia).sort(), [[], ["email"]]);
  });
});

describe("an alert with a very long detail", () => {
  it("shortens the texts and keeps every field", async () => {
    const accountId = await watched();
    const text = "x".repeat(9000);
    await alertProtection(accountId, [{ kind: "restoreFailed", profileId: "p1", key: "long", fields: ["description"], values: { name: "Bakery" }, reason: { code: "indisponivel", detail: text }, detail: { field: "description", text } }]);
    const [{ detail }] = await listAlerts(accountId);
    assert.equal(detail.field, "description");
    assert.match(String(detail.text), /^x{1000,}$/);
  });
});
