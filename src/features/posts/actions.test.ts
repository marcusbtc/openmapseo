import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { db } = await import("@/platform/db/db");
const actions = await import("./actions");
const google = await import("./google-post/google-actions");
const { linkToGoogle, locationOf } = await import("@/features/reviews/business-world");
const { changeAccountSchedule: saveSchedule, readAccountSchedule } = await import("./scheduling/schedule");

const root = process.cwd();
const directory = mkdtempSync(path.join(tmpdir(), "post-actions-"));
process.chdir(directory);
process.env.APP_SECRET = "s".repeat(40);

const closed = globalThis.fetch;
const prompts: string[] = [];

function answerAi(answer: unknown): void {
  process.env.ANTHROPIC_API_KEY = "test";
  globalThis.fetch = async (_url, init) => {
    prompts.push(String(init?.body));
    return Response.json({ content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } });
  };
}

const draft = { refused: false, title: "Fresh bread", text: "Our bakery takes the first batch out of the oven at seven, every single morning.", button: "learn_more" };
const writing = { topic: "fresh bread", kind: "novidade", language: "en", tone: "friendly" };
const post = (id: string, profileId?: string) => ({ tipo: "criar", id, postType: "novidade", titulo: "Bread", texto: "Fresh today.", dia: "2027-03-02", cta: { tipo: "nenhum" }, ...(profileId ? { profileId } : {}) });

async function posts(accountId: string) {
  const reading = await readAccountSchedule(accountId);
  assert.ok(reading.ok);
  return reading.schedule.posts.map(({ id, profileId, titulo: title }) => ({ id, profileId: profileId ?? null, title }));
}

afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
  globalThis.fetch = closed;
  prompts.length = 0;
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
  removeTestDatabase();
});

describe("the post calendar writes to the business on screen", () => {
  it("saves a new post in the business named by the screen", async () => {
    const { accountId, second } = await twoBusinesses();
    assert.deepEqual(await actions.changePostAction(post("one", second)), { error: null });
    assert.deepEqual(await posts(accountId), [{ id: "one", profileId: second, title: "Bread" }]);
  });

  it("lets an analyst who sees only the second business write there and nowhere else", async () => {
    const { accountId, main, second, foreign } = await twoBusinesses("analista", "second");
    assert.deepEqual(await actions.changePostAction(post("mine", second)), { error: null });
    for (const [id, profileId] of [["on-main", main], ["on-foreign", foreign], ["nowhere", undefined]] as const) assert.notEqual((await actions.changePostAction(post(id, profileId))).error, null, id);
    assert.deepEqual((await posts(accountId)).map(({ id }) => id), ["mine"]);
  });

  it("keeps a post of another business out of reach of who only sees the second one", async () => {
    const { accountId, main, second, userId } = await twoBusinesses();
    assert.deepEqual(await actions.changePostAction(post("main-post", main)), { error: null });
    await db.user.update({ where: { id: userId }, data: { role: "analista" } });
    await db.profileAccess.create({ data: { userId, profileId: second } });
    assert.notEqual((await actions.changePostAction({ tipo: "editar", id: "main-post", titulo: "Changed" })).error, null);
    assert.notEqual((await actions.changePostAction({ tipo: "apagar", id: "main-post" })).error, null);
    assert.deepEqual(await posts(accountId), [{ id: "main-post", profileId: main, title: "Bread" }]);
  });

  it("refuses a reader", async () => {
    const { accountId, second } = await twoBusinesses("leitor");
    assert.notEqual((await actions.changePostAction(post("one", second))).error, null);
    assert.deepEqual(await posts(accountId), []);
  });
});

describe("AI writes and charges for the business on screen", () => {
  it("tells the model about that business and not about the main one", async () => {
    const { accountId, second } = await twoBusinesses();
    await db.creditBalance.create({ data: { accountId, balance: 10 } });
    answerAi(draft);
    const written = await actions.writePostDraftAction({ ...writing, profileId: second });
    assert.ok(written.ok, JSON.stringify(written));
    assert.equal(prompts.length, 1);
    assert.match(prompts[0]!, /Second bakery/);
    assert.doesNotMatch(prompts[0]!, /Main bakery/);
  });

  it("puts the drafts of a filled month in that business", async () => {
    const { accountId, second } = await twoBusinesses();
    await db.creditBalance.create({ data: { accountId, balance: 10 } });
    answerAi(draft);
    const filled = await actions.fillMonthAction({ ...writing, profileId: second, count: 1, weekdays: [0, 1, 2, 3, 4, 5, 6], timeZone: "UTC" });
    assert.ok(filled.ok, JSON.stringify(filled));
    assert.deepEqual((await posts(accountId)).map(({ profileId }) => profileId), [second]);
  });

  it("neither asks the model nor charges for a business the person may not see", async () => {
    const { accountId, main, foreign } = await twoBusinesses("analista", "second");
    await db.creditBalance.create({ data: { accountId, balance: 10 } });
    answerAi(draft);
    for (const profileId of [main, foreign, null, undefined]) {
      assert.equal((await actions.writePostDraftAction({ ...writing, profileId })).ok, false);
      assert.equal((await actions.fillMonthAction({ ...writing, profileId, count: 1, weekdays: [1], timeZone: "UTC" })).ok, false);
      assert.equal((await actions.generatePostImageAction({ subject: "Bread on a wooden table", language: "en", recipe: "auto", references: [], logo: false, profileId })).ok, false);
    }
    assert.equal(prompts.length, 0);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance, 10);
  });
});

describe("Google posts go to the business on screen", () => {
  const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  it("schedules a post without a business for the business named by the screen", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    await saveSchedule(world.accountId, { tipo: "criar", id: "loose", postType: "novidade", titulo: "Bread", texto: "Fresh today.", dia: nextWeek, cta: { tipo: "nenhum" } });
    assert.deepEqual(await actions.schedulePostAction({ id: "loose", time: "09:00", timeZone: "UTC", profileId: world.second }), { ok: true });
    assert.deepEqual(await db.scheduledPost.findMany({ where: { accountId: world.accountId }, select: { postId: true, profileId: true } }), [{ postId: "loose", profileId: world.second }]);
  });

  it("lists the photos of the business named by the screen", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    const asked: string[] = [];
    globalThis.fetch = async (url) => {
      asked.push(String(url));
      return Response.json({ mediaItems: [] });
    };
    assert.equal((await google.listProfilePhotosAction(world.second)).ok, true);
    assert.ok(asked.length > 0);
    for (const url of asked) assert.ok(url.includes(locationOf(world.second)), url);
  });

  it("refuses the photos, the preview and the publication of a business the person may not see", async () => {
    const { main, foreign } = await twoBusinesses("analista", "second");
    for (const profileId of [main, foreign, null, undefined]) {
      assert.deepEqual(await google.listProfilePhotosAction(profileId), { ok: false, error: "nao_encontrado" });
      assert.deepEqual(await google.prepareGooglePost(profileId, "new", {}), { ok: false, error: "nao_encontrado" });
      assert.deepEqual(await google.publishGooglePost(profileId, "new", {}, "", true), { ok: false, error: "nao_encontrado" });
    }
  });
});
