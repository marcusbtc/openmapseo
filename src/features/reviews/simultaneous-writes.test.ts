import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import type { ReviewInput } from "@/platform/google-business/replies-api";

process.env.APP_SECRET = "s".repeat(40);

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { db } = await import("@/platform/db/db");
const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
const { PrismaClient } = await import("@/generated/prisma/client");
const { databaseUrl } = await import("@/platform/db/database-url.mjs");
const { addReview } = await import("./add-review");
const { linkToGoogle, locationOf, reviewId, savedReview, saveReviews, waiting } = await import("./business-world");
const { copyFromAccountReviews, releaseStale, storeReviews } = await import("./inbox/inbox-store");
const { approveMany } = await import("./bulk-publish");
type PublishDeps = import("./bulk-publish").PublishDeps;

const root = process.cwd();
const directory = mkdtempSync(path.join(tmpdir(), "review-writes-"));
process.chdir(directory);

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
  removeTestDatabase();
});

const fetched = (profileId: string, name: string, change: Partial<ReviewInput> = {}): ReviewInput => ({
  id: reviewId(profileId, name),
  author: name,
  stars: 5,
  text: `${name} liked the bread.`,
  createdAt: "2026-12-01T10:00:00Z",
  googleReply: null,
  ...change,
});

function afterNextRead(write: () => Promise<unknown>): void {
  const { findMany } = db.profileReview;
  const readThenWrite = async (query: Parameters<typeof findMany>[0]) => {
    Object.assign(db.profileReview, { findMany });
    const rows = await findMany(query);
    await write();
    return rows;
  };
  Object.assign(db.profileReview, { findMany: readThenWrite });
}

async function linkedBusinesses() {
  const world = await twoBusinesses();
  await linkToGoogle(world);
  return world;
}

describe("reviews written by two requests at the same time", () => {
  it("are stored once and reported as new by one of the two", async () => {
    const { accountId, main } = await linkedBusinesses();
    const location = locationOf(main);
    const first: ReviewInput[] = [];
    afterNextRead(async () => first.push(...(await storeReviews(accountId, location, [fetched(main, "Mia"), fetched(main, "Sam")], new Date()))));
    const second = await storeReviews(accountId, location, [fetched(main, "Mia"), fetched(main, "Sam", { stars: 2, googleReply: "Thanks, Sam." }), fetched(main, "Zoe")], new Date());
    assert.deepEqual(first.map((review) => review.author), ["Mia", "Sam"]);
    assert.deepEqual(second.map((review) => review.author), ["Zoe"]);
    const rows = await db.profileReview.findMany({ where: { accountId }, orderBy: { author: "asc" }, select: { author: true, stars: true, googleReply: true } });
    assert.deepEqual(rows, [
      { author: "Mia", stars: 5, googleReply: null },
      { author: "Sam", stars: 2, googleReply: "Thanks, Sam." },
      { author: "Zoe", stars: 5, googleReply: null },
    ]);
  });

  it("keep the saved draft when the review arrives from Google during the copy", async () => {
    const { accountId, main } = await linkedBusinesses();
    saveReviews(accountId, [savedReview(reviewId(main, "Mia"), "Mia", waiting("Thanks, Mia.")), savedReview(reviewId(main, "Sam"), "Sam")]);
    afterNextRead(() => storeReviews(accountId, locationOf(main), [fetched(main, "Mia"), fetched(main, "Sam")], new Date()));
    await copyFromAccountReviews(accountId);
    const rows = await db.profileReview.findMany({ where: { accountId }, orderBy: { author: "asc" }, select: { author: true, state: true, draft: true, draftCredits: true } });
    assert.deepEqual(rows, [
      { author: "Mia", state: "awaiting", draft: "Thanks, Mia.", draftCredits: 1 },
      { author: "Sam", state: "none", draft: null, draftCredits: 0 },
    ]);
  });

  it("are added in one statement, so two requests cannot collide", async () => {
    const { accountId, main } = await linkedBusinesses();
    const sql: string[] = [];
    const watched = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: databaseUrl() }), log: [{ emit: "event", level: "query" }] });
    watched.$on("query", (event) => sql.push(event.query));
    const review = { accountId, reviewName: reviewId(main, "Mia"), location: locationOf(main), author: "Mia", stars: 5, text: "Good bread.", reviewedAt: new Date(), syncedAt: new Date() };
    assert.equal(await addReview(watched, review), null);
    assert.equal((await addReview(watched, { ...review, stars: 1 }))?.stars, 5);
    assert.equal(sql.length, 2);
    for (const statement of sql) assert.match(statement, /^INSERT .* ON CONFLICT /s);
    await watched.$disconnect();
  });
});

describe("a reply on its way to Google", () => {
  const START = new Date("2027-02-01T12:00:00Z");
  const seconds = (n: number) => new Date(START.getTime() + n * 1000);

  async function readyReplies(names: string[]) {
    const { accountId, main } = await linkedBusinesses();
    const location = locationOf(main);
    saveReviews(accountId, names.map((name) => savedReview(reviewId(main, name), name, waiting(`Thanks, ${name}.`))));
    await copyFromAccountReviews(accountId);
    const clock = { now: START };
    const publish = (reply: (name: string) => Promise<void>) => {
      const google = { list: async () => [], read: async () => Promise.reject(new Error("not used")), reply: async (_location: string, id: string, text: string) => (await reply(id.split("/").at(-1)!), text) };
      const deps: PublishDeps = { open: (_accountId, run) => run(google), pace: { wait: async () => {} }, now: () => clock.now, perRun: 20 };
      return approveMany(accountId, [{ id: main, name: "Main", location }], names.map((name) => ({ id: reviewId(main, name) })), deps);
    };
    const saved = async (name: string) => {
      const row = await db.profileReview.findUniqueOrThrow({ where: { accountId_reviewName: { accountId, reviewName: reviewId(main, name) } } });
      return [row.state, row.googleReply, row.errorCode];
    };
    return { accountId, main, location, clock, publish, saved };
  }

  it("has two minutes of its own, also at the end of a slow batch", async () => {
    const { accountId, clock, publish, saved } = await readyReplies(["Mia", "Sam"]);
    await publish(async (name) => {
      if (name === "Mia") clock.now = seconds(115);
      else await releaseStale(accountId, seconds(121));
    });
    assert.deepEqual(await saved("Sam"), ["published", "Thanks, Sam.", null]);
  });

  it("is published when Google accepts it after the inbox gave it up", async () => {
    const { accountId, publish, saved } = await readyReplies(["Mia"]);
    const between: unknown[] = [];
    await publish(async () => {
      await releaseStale(accountId, seconds(121));
      between.push(await saved("Mia"));
    });
    assert.deepEqual(between, [["failed", null, "interrompido"]]);
    assert.deepEqual(await saved("Mia"), ["published", "Thanks, Mia.", null]);
  });

  it("keeps its text when a fetch that started earlier saves the review without it", async () => {
    const { accountId, main, location, publish, saved } = await readyReplies(["Mia"]);
    afterNextRead(() => publish(async () => {}));
    await storeReviews(accountId, location, [fetched(main, "Mia")], seconds(5));
    assert.deepEqual(await saved("Mia"), ["published", "Thanks, Mia.", null]);
  });

  it("loses the text of a reply that somebody removed on Google when the app did not publish it", async () => {
    const { accountId, main, location, saved } = await readyReplies(["Mia"]);
    await storeReviews(accountId, location, [fetched(main, "Mia", { googleReply: "From the phone." })], START);
    await storeReviews(accountId, location, [fetched(main, "Mia")], seconds(5));
    assert.equal((await saved("Mia"))[1], null);
  });
});
