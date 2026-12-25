import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { mainBusinessId } = await import("./main-id");
const { requestedBusiness, saveChoice } = await import("./scoped-business");
const { currentScope } = await import("@/features/team/scope");
const { chooseBusinessAction, setPrimaryAction } = await import("./actions");

const favorites = async (accountId: string) => (await db.googleProfile.findMany({ where: { accountId, favorite: true }, select: { id: true } })).map((p) => p.id);
const opened = async (asked?: string) => {
  const scope = await currentScope();
  assert.ok(scope);
  const page = await requestedBusiness(scope, asked);
  return page.state === "found" ? page.business.id : page.state;
};

async function colleague(accountId: string, role: string, profiles: string[] = []): Promise<{ id: string; signIn: () => void }> {
  const user = await db.user.create({ data: { accountId, name: "Bea", email: `bea-${accountId}-${role}@example.com`, passwordHash: "x", role } });
  for (const profileId of profiles) await db.profileAccess.create({ data: { userId: user.id, profileId } });
  return { id: user.id, signIn: () => signInAs({ id: user.id, name: "Bea", email: user.email, accountId }) };
}

describe("the business each person chose", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("opens on the next visit, and the main business stays the same", async () => {
    const { accountId, main, second } = await twoBusinesses();
    assert.equal(await opened(), main);
    assert.deepEqual(await chooseBusinessAction(second), { ok: true });
    assert.equal(await opened(), second);
    assert.deepEqual(await favorites(accountId), [main]);
    assert.equal(await mainBusinessId(accountId), main);
  });

  it("changes nothing for a colleague", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await chooseBusinessAction(second);
    const other = await colleague(accountId, "gerente");
    other.signIn();
    assert.equal(await opened(), main);
  });

  it("works for a person who can only read", async () => {
    const { accountId, main, second } = await twoBusinesses();
    const reader = await colleague(accountId, "leitor", [main, second]);
    reader.signIn();
    assert.equal(await opened(), main);
    assert.deepEqual(await chooseBusinessAction(second), { ok: true });
    assert.equal(await opened(), second);
  });

  it("refuses a business the person may not see and keeps the choice", async () => {
    const { accountId, main, second, foreign } = await twoBusinesses("analista", "second");
    for (const wrong of [main, foreign, "missing", "", 7 as unknown as string]) assert.equal((await chooseBusinessAction(wrong)).ok, false);
    assert.equal(await opened(), second);
    assert.deepEqual(await favorites(accountId), [main]);
  });

  it("is ignored once the business is gone or the access ends", async () => {
    const { userId, main, second, foreign } = await twoBusinesses();
    await saveChoice(userId, second);
    await db.googleProfile.update({ where: { id: second }, data: { active: false } });
    assert.equal(await opened(), main);
    await saveChoice(userId, foreign);
    assert.equal(await opened(), main);
  });

  it("the address wins over the choice", async () => {
    const { main, second } = await twoBusinesses();
    await chooseBusinessAction(second);
    assert.equal(await opened(main), main);
  });

  it("makes a business the main one only through the separate action", async () => {
    const { accountId, second } = await twoBusinesses();
    assert.deepEqual(await setPrimaryAction(second), { ok: true });
    assert.deepEqual(await favorites(accountId), [second]);
  });
});
