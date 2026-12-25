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
const { copyFromAccountReviews, storeReviews } = await import("./inbox/inbox-store");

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
  autor: name,
  estrelas: 5,
  texto: `${name} liked the bread.`,
  criadaEm: "2026-12-01T10:00:00Z",
  respostaGoogle: null,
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
    const second = await storeReviews(accountId, location, [fetched(main, "Mia"), fetched(main, "Sam", { estrelas: 2, respostaGoogle: "Thanks, Sam." }), fetched(main, "Zoe")], new Date());
    assert.deepEqual(first.map((review) => review.autor), ["Mia", "Sam"]);
    assert.deepEqual(second.map((review) => review.autor), ["Zoe"]);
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
