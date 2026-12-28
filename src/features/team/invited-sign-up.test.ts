import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { prisma } = await import("@/platform/db/prisma");
const { createProvisioning } = await import("@/platform/auth/provisioning");
const { createInvite } = await import("./team");

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

let serial = 0;

async function invited(role: "gerente" | "analista") {
  serial += 1;
  const { id: accountId } = await db.account.create({ data: { name: `Agency ${serial}` } });
  const owner = await db.user.create({ data: { accountId, name: "Ada", email: `ada-${serial}@example.com`, role: "dono" } });
  const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual" } });
  const person = { name: "Ben", email: `ben-${serial}@example.com` };
  assert.ok((await createInvite(accountId, owner.id, person.email, role, [profileId])).ok);
  const accepted = async () => (await db.teamInvite.findFirstOrThrow({ where: { email: person.email } })).acceptedAt !== null;
  const provisioning = createProvisioning(prisma, () => true);
  const join = async () => {
    const placement = await provisioning.place(person, null);
    const user = await db.user.create({ data: { ...person, ...placement } });
    await provisioning.welcome({ id: user.id, email: person.email, accountId: placement.accountId });
    return user;
  };
  return { accountId, profileId, person, accepted, provisioning, join };
}

describe("signing up with an invitation", () => {
  it("keeps the invitation open when the sign-up fails, so the next try still joins the team", async () => {
    const { accountId, person, accepted, provisioning, join } = await invited("gerente");
    await provisioning.place(person, null);
    assert.equal(await accepted(), false);
    const user = await join();
    assert.deepEqual([user.accountId, user.role], [accountId, "gerente"]);
    assert.equal(await accepted(), true);
  });

  it("gives the clients of the invitation to the person who joined", async () => {
    const { profileId, accepted, join } = await invited("analista");
    const user = await join();
    assert.deepEqual((await db.profileAccess.findMany({ where: { userId: user.id } })).map((access) => access.profileId), [profileId]);
    assert.equal(await accepted(), true);
  });
});
