import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { askQuestionsAction } = await import("./actions");

describe("a question search belongs to the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("runs for the page's business, even when a limited member may not see the main one", async () => {
    const member = await twoBusinesses("analista", "second");
    assert.deepEqual(await askQuestionsAction(member.second, "clean a couch", "BR", "ask-12345678"), { ok: false, codigo: "sem_acesso" });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(askQuestionsAction(ids.foreign, "clean a couch", "BR", "ask-12345678"), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(askQuestionsAction(member.main, "clean a couch", "BR", "ask-12345678"), refused("clienteFora"));
  });

  it("asks which business it is for when the account has one", async () => {
    await twoBusinesses();
    await assert.rejects(askQuestionsAction(null, "clean a couch", "BR", "ask-12345678"), refused("clienteFora"));
    await twoBusinesses("analista", "second");
    await assert.rejects(askQuestionsAction(null, "clean a couch", "BR", "ask-12345678"), refused("clienteFora"));
  });

  it("still runs for an account without a business", async () => {
    const account = await db.account.create({ data: { name: "No business yet" } });
    const user = await db.user.create({ data: { accountId: account.id, name: "Bo", email: "bo@example.com", passwordHash: "x", role: "dono" } });
    signInAs({ id: user.id, name: "Bo", email: user.email, accountId: account.id });
    assert.deepEqual(await askQuestionsAction(null, "clean a couch", "BR", "ask-12345678"), { ok: false, codigo: "sem_acesso" });
  });
});
