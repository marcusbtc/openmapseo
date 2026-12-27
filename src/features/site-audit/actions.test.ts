import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { runAuditAction } = await import("./actions");

function form(profileId: string): FormData {
  const data = new FormData();
  data.set("profileId", profileId);
  return data;
}

async function offlineSites(ids: { main: string; second: string }) {
  await db.googleProfile.update({ where: { id: ids.main }, data: { site: null } });
  await db.googleProfile.update({ where: { id: ids.second }, data: { site: "https://shop.localhost" } });
}

const outcome = async (run: ReturnType<typeof runAuditAction>) => {
  const { ok, error } = await run;
  return { ok, error };
};

describe("the site audit acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("audits the site of the page's business, not the main one", async () => {
    const ids = await twoBusinesses();
    await offlineSites(ids);
    assert.deepEqual(await outcome(runAuditAction(null, form(ids.second))), { ok: false, error: "endereco" });
  });

  it("refuses a business the person may not see", async () => {
    const ids = await twoBusinesses();
    await offlineSites(ids);
    assert.deepEqual(await outcome(runAuditAction(null, form(ids.foreign))), { ok: false, error: "plano" });
    const member = await twoBusinesses("analista", "second");
    await offlineSites(member);
    assert.deepEqual(await outcome(runAuditAction(null, form(member.main))), { ok: false, error: "plano" });
    assert.deepEqual(await outcome(runAuditAction(null, form(member.second))), { ok: false, error: "endereco" });
  });
});
