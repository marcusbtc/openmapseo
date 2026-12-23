import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { connectProfileAction } = await import("@/features/gbp/identity-actions");
const { connectProfile } = await import("@/features/gbp/record");
const { saveTypedProfile } = await import("@/features/gbp/typed-profile");
const { db } = await import("@/platform/db/db");

const mainOnes = async (accountId: string) => (await db.googleProfile.findMany({ where: { accountId, favorite: true }, select: { id: true } })).map(({ id }) => id);

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("adding a business", () => {
  it("keeps the main business and becomes the choice of the person who added it", async () => {
    const { accountId, main, userId } = await twoBusinesses();
    const colleague = await db.user.create({ data: { accountId, name: "Grace", email: `grace-${accountId}@example.com`, passwordHash: "x", role: "dono" } });
    const added = await connectProfileAction("Third bakery", "Asunción", "");
    assert.ok(added.ok, JSON.stringify(added));
    assert.deepEqual(await mainOnes(accountId), [main]);
    const chosen = await db.user.findMany({ where: { accountId }, select: { id: true, chosenProfileId: true } });
    assert.equal(chosen.find(({ id }) => id === userId)?.chosenProfileId, added.profile.id);
    assert.equal(chosen.find(({ id }) => id === colleague.id)?.chosenProfileId, null);
  });

  it("makes it the main one when asked, and then only that one is", async () => {
    const { accountId } = await twoBusinesses();
    const added = await connectProfile(accountId, { nome: "Third bakery", cidade: "Asunción", link: "" }, { makeMain: true });
    assert.ok(added.ok, JSON.stringify(added));
    assert.deepEqual(await mainOnes(accountId), [added.profile.id]);
  });

  it("makes the first business of an account the main one", async () => {
    const { id: accountId } = await db.account.create({ data: { name: "New" } });
    const first = await saveTypedProfile(accountId, { name: "First", city: "Asunción", site: null }, null, { makeMain: false });
    await saveTypedProfile(accountId, { name: "Next", city: "Asunción", site: null }, null, { makeMain: false });
    assert.deepEqual(await mainOnes(accountId), [first]);
  });

  it("marks the business that was already treated as the main one when none was marked", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await db.googleProfile.updateMany({ where: { accountId }, data: { favorite: false } });
    await db.googleProfile.update({ where: { id: second }, data: { updatedAt: new Date(2030, 0, 1) } });
    await db.googleProfile.update({ where: { id: main }, data: { updatedAt: new Date(2020, 0, 1) } });
    await saveTypedProfile(accountId, { name: "Third", city: "Asunción", site: null }, null, { makeMain: false });
    assert.deepEqual(await mainOnes(accountId), [second]);
  });
});
