import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import * as fc from "fast-check";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { ReviewInput } from "@/platform/google-business/replies-api";

const { db } = await import("@/platform/db/db");
const { storeReviews } = await import("./inbox/inbox-store");

const LOCATION = "accounts/9/locations/1";

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

const review = fc.record({ author: fc.constantFrom("Mia", "Sam", "Zoe", "Leo"), stars: fc.integer({ min: 1, max: 5 }) });
const batch = fc.uniqueArray(review, { minLength: 1, selector: (item) => item.author });

const fetched = ({ author, stars }: { author: string; stars: number }): ReviewInput => ({
  id: `${LOCATION}/reviews/${author}`,
  autor: author,
  estrelas: stars,
  texto: "Good bread.",
  criadaEm: "2026-12-01T10:00:00Z",
  respostaGoogle: null,
});

describe("the same reviews fetched by several requests at once", () => {
  it("are stored once, with the stars one of them read, and reported as new by exactly one", () =>
    fc.assert(
      fc.property(fc.array(batch, { minLength: 2, maxLength: 4 }), async (batches) => {
        const { id: accountId } = await db.account.create({ data: { name: "Agency" } });
        const news = await Promise.all(batches.map((items) => storeReviews(accountId, LOCATION, items.map(fetched), new Date())));
        const authors = [...new Set(batches.flat().map((item) => item.author))].sort();
        const stored = await db.profileReview.findMany({ where: { accountId }, orderBy: { author: "asc" }, select: { author: true, stars: true } });
        assert.deepEqual(stored.map((row) => row.author), authors);
        assert.deepEqual(news.flat().map((item) => item.autor).sort(), authors);
        for (const row of stored) assert.ok(batches.flat().some((item) => item.author === row.author && item.stars === row.stars));
      }),
      { examples: [[[[{ author: "Mia", stars: 1 }], [{ author: "Mia", stars: 1 }]]]] },
    ));
});
