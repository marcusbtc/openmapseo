import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { competitorsOfBoth } = await import("@/features/competitors/business-world");
const { linkToGoogle, locationOf } = await import("@/features/reviews/business-world");
const { competitorQuote, ownQuote } = await import("./run");
const { runCompetitorThemesAction, runOwnThemesAction } = await import("./actions");

const root = process.cwd();
const directory = mkdtempSync(path.join(tmpdir(), "theme-actions-"));
process.chdir(directory);
process.env.APP_SECRET = "s".repeat(40);
process.env.ANTHROPIC_API_KEY = "test";
process.env.DATAFORSEO_LOGIN = "login-of-this-test";
process.env.DATAFORSEO_PASSWORD = "password-of-this-test";

const closed = globalThis.fetch;
const asked: string[] = [];
globalThis.fetch = async (_url, init) => {
  asked.push(String(init?.body));
  return Response.json({ status_code: 20000, tasks: [{ id: "task-1", status_code: 20100, result: null }], content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
};

afterEach(() => void (asked.length = 0));
after(async () => {
  globalThis.fetch = closed;
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
  removeTestDatabase();
});

async function world(...person: Parameters<typeof twoBusinesses>) {
  const ids = await twoBusinesses(...person);
  await linkToGoogle(ids);
  await competitorsOfBoth(ids);
  await db.creditBalance.upsert({ where: { accountId: ids.accountId }, create: { accountId: ids.accountId, balance: 1000 }, update: { balance: 1000 } });
  for (const id of [ids.main, ids.second]) {
    for (let index = 0; index < 20; index += 1) {
      await db.profileReview.create({ data: { accountId: ids.accountId, location: locationOf(id), reviewName: `${id}-${index}`, author: "Ana", stars: 4, text: `Visit ${index} to ${id}`, reviewedAt: new Date(), syncedAt: new Date() } });
    }
  }
  return ids;
}

describe("the review themes act on the business the page shows", () => {
  it("reads the reviews of the page's business", async () => {
    const { accountId, main, second } = await world();
    await runOwnThemesAction(second, (await ownQuote(accountId, second)).credits);
    assert.ok(asked.length > 0);
    for (const body of asked) {
      assert.ok(body.includes(`to ${second}`), body.slice(0, 300));
      assert.ok(!body.includes(main), body.slice(0, 300));
    }
  });

  it("knows only the rivals of the page's business", async () => {
    const { accountId, main, second } = await world();
    assert.equal((await runCompetitorThemesAction(second, [`rival-${second}`], competitorQuote())).ok, true);
    assert.deepEqual((await db.reviewSentiment.findMany({ where: { accountId }, select: { profileId: true, name: true } })), [{ profileId: second, name: `Rival of ${second}` }]);
    asked.length = 0;
    assert.equal((await runCompetitorThemesAction(second, [`rival-${main}`], competitorQuote())).ok, false);
    assert.deepEqual(asked, []);
  });

  it("asks nothing for a business the person may not see", async () => {
    const { main, foreign } = await world("analista", "second");
    for (const id of [main, foreign, ""]) {
      assert.equal((await runOwnThemesAction(id, 100)).ok, false);
      assert.equal((await runCompetitorThemesAction(id, [`rival-${id}`], 100)).ok, false);
    }
    assert.deepEqual(asked, []);
  });
});
