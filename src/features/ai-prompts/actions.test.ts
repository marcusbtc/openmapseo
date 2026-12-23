import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { researchPromptsAction, savePromptsAction } = await import("./actions");
const { readPromptSet, savePromptSet } = await import("./store");

describe("AI prompts act on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("saves the list on the page's business and leaves the main business alone", async () => {
    const ids = await twoBusinesses();
    await savePromptSet(ids.accountId, ids.main, ["best bakery near me"]);
    const saved = await savePromptsAction(ids.second, ["dentist open sunday", "emergency dentist"]);
    assert.deepEqual(saved, { ok: true, count: 2 });
    assert.deepEqual((await readPromptSet(ids.accountId, ids.second)).prompts, ["dentist open sunday", "emergency dentist"]);
    assert.deepEqual((await readPromptSet(ids.accountId, ids.main)).prompts, ["best bakery near me"]);
  });

  it("refuses a business of another account or one a limited member may not see", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(savePromptsAction(ids.foreign, ["x"]), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(savePromptsAction(member.main, ["x"]), refused("clienteFora"));
    assert.deepEqual(await savePromptsAction(member.second, ["bakery open now"]), { ok: true, count: 1 });
  });

  it("researches for the page's business, even when a limited member may not see the main one", async () => {
    const member = await twoBusinesses("analista", "second");
    const result = await researchPromptsAction({ profileId: member.second, key: "k1234567890", language: "en" });
    assert.notEqual(result.ok === false && result.code, "no_profile");
    await assert.rejects(researchPromptsAction({ profileId: member.main, key: "k1234567891", language: "en" }), refused("clienteFora"));
  });
});
