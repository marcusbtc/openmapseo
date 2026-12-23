import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { saveCampaignAction } = await import("./actions");
const { editorBusinesses } = await import("./editor-business");
const { readCampaignInput } = await import("./model");
const { createCampaign } = await import("./store");

const FORM = { keywords: "bakery\ncroissant", size: 3, spacingKm: 1, level: "standard", frequency: "weekly", weekday: 1, hour: 9, timeZone: "America/Sao_Paulo", language: "en" };

async function campaignOnInactiveBusiness() {
  const ids = await twoBusinesses();
  const input = readCampaignInput(FORM);
  assert.notEqual(typeof input, "string");
  const created = await createCampaign(ids.accountId, ids.second, input as Exclude<typeof input, string>, { runNow: false });
  assert.ok(created.ok);
  await db.googleProfile.update({ where: { id: ids.second }, data: { active: false } });
  return { ...ids, campaignId: created.campaign.id };
}

describe("editing a campaign of an inactive business", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("offers the original business first, marked as inactive", async () => {
    const ids = await campaignOnInactiveBusiness();
    const options = await editorBusinesses({ accountId: ids.accountId, perfis: null }, ids.second);
    assert.deepEqual(
      options.map((o) => [o.id, o.inactive === true]),
      [
        [ids.second, true],
        [ids.main, false],
      ],
    );
    assert.deepEqual((await editorBusinesses({ accountId: ids.accountId, perfis: null }, null)).map((o) => o.id), [ids.main]);
    assert.deepEqual((await editorBusinesses({ accountId: ids.accountId, perfis: [ids.main] }, ids.second)).map((o) => o.id), [ids.main]);
  });

  it("keeps the original business when a small change is saved", async () => {
    const ids = await campaignOnInactiveBusiness();
    const saved = await saveCampaignAction({ ...FORM, id: ids.campaignId, profileId: ids.second, keywords: "bakery\ncroissant\nbaguette" });
    assert.deepEqual(saved, { ok: true, id: ids.campaignId });
    const row = await db.gridCampaign.findUniqueOrThrow({ where: { id: ids.campaignId }, select: { profileId: true, keywordsJson: true } });
    assert.deepEqual(row, { profileId: ids.second, keywordsJson: JSON.stringify(["bakery", "croissant", "baguette"]) });
  });

  it("moves the campaign only when an active business is chosen", async () => {
    const ids = await campaignOnInactiveBusiness();
    assert.deepEqual(await saveCampaignAction({ ...FORM, id: ids.campaignId, profileId: ids.main }), { ok: true, id: ids.campaignId });
    assert.equal((await db.gridCampaign.findUniqueOrThrow({ where: { id: ids.campaignId } })).profileId, ids.main);
    assert.deepEqual(await saveCampaignAction({ ...FORM, id: ids.campaignId, profileId: ids.second }), { ok: false, codigo: "sem_perfil" });
  });
});
