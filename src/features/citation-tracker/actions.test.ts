import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { addDirectoryAction, recheckListingAction, removeDirectoryAction, updateListingAction } = await import("./actions");

const DIRECTORY = { name: "Bakery guide", url: "https://guide.example.com" };

const listings = (accountId: string) => db.citationListing.findMany({ where: { accountId }, select: { profileId: true, customName: true, status: true } });

describe("the citation tracker acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("adds, updates, checks and removes a directory of the page's business only", async () => {
    const ids = await twoBusinesses();
    const added = await addDirectoryAction(ids.second, DIRECTORY);
    assert.equal(added.ok, true);
    const id = added.ok ? added.id : "";
    assert.deepEqual(await listings(ids.accountId), [{ profileId: ids.second, customName: "Bakery guide", status: "todo" }]);
    const updated = await updateListingAction(ids.second, id, { status: "submitted" });
    assert.equal(updated.ok && updated.row.status, "submitted");
    assert.deepEqual(await recheckListingAction(ids.second, id), { ok: false, code: "no_url" });
    assert.deepEqual(await removeDirectoryAction(ids.second, id), { ok: true });
    assert.deepEqual(await listings(ids.accountId), []);
  });

  it("refuses a business the person may not see", async () => {
    const ids = await twoBusinesses();
    assert.deepEqual(await addDirectoryAction(ids.foreign, DIRECTORY), { ok: false, code: "role" });
    const member = await twoBusinesses("analista", "second");
    assert.deepEqual(await addDirectoryAction(member.main, DIRECTORY), { ok: false, code: "role" });
    assert.equal((await addDirectoryAction(member.second, DIRECTORY)).ok, true);
    assert.deepEqual(await listings(ids.accountId), []);
    assert.deepEqual(await listings(member.accountId), [{ profileId: member.second, customName: "Bakery guide", status: "todo" }]);
  });
});
