import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { analyzeDomainAction } = await import("./actions");

describe("the domain analysis belongs to the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("runs for the page's business, even when a limited member may not see the main one", async () => {
    const member = await twoBusinesses("analista", "second");
    assert.deepEqual(await analyzeDomainAction(member.second, "example.com", "BR", "dom-12345678"), { ok: false, codigo: "sem_acesso" });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(analyzeDomainAction(ids.foreign, "example.com", "BR", "dom-12345678"), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(analyzeDomainAction(member.main, "example.com", "BR", "dom-12345678"), refused("clienteFora"));
  });

  it("asks which business it is for when the account has one", async () => {
    await twoBusinesses();
    await assert.rejects(analyzeDomainAction(null, "example.com", "BR", "dom-12345678"), refused("clienteFora"));
    await twoBusinesses("analista", "second");
    await assert.rejects(analyzeDomainAction(null, "example.com", "BR", "dom-12345678"), refused("clienteFora"));
  });

  it("still runs for an account without a business", async () => {
    const account = await db.account.create({ data: { name: "No business yet" } });
    const user = await db.user.create({ data: { accountId: account.id, name: "Bo", email: "bo@example.com", passwordHash: "x", role: "dono" } });
    signInAs({ id: user.id, nome: "Bo", email: user.email, accountId: account.id });
    assert.deepEqual(await analyzeDomainAction(null, "example.com", "BR", "dom-12345678"), { ok: false, codigo: "sem_acesso" });
  });
});
