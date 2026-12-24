import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { reportedBusiness } = await import("./bug-send");

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("the business named in a bug report", () => {
  it("is left out for a member who may not see it", async () => {
    const owner = await twoBusinesses();
    const { name } = await db.googleProfile.findUniqueOrThrow({ where: { id: owner.main } });
    assert.equal(await reportedBusiness(owner.accountId), name);
    const member = await twoBusinesses("analista", "second");
    assert.equal(await reportedBusiness(member.accountId), null);
  });
});
