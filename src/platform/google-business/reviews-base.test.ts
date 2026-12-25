import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalPostsError, V4 } from "./local-posts-api";
import { reviewsBase, reviewsClient } from "./replies-api";

describe("reviews API address", () => {
  it("accepts a local mock address only", () => {
    assert.equal(reviewsBase(undefined), V4);
    assert.equal(reviewsBase("http://127.0.0.1:3172"), "http://127.0.0.1:3172");
    assert.equal(reviewsBase("http://localhost:3172/v4/"), "http://localhost:3172/v4");
    assert.equal(reviewsBase(" http://localhost:3172 "), "http://localhost:3172");
    assert.equal(reviewsBase("https://evil.example.com"), V4);
    assert.equal(reviewsBase("http://localhost.evil.com"), V4);
  });

  it("lists and replies on the location it was built for, through the chosen address", async () => {
    const calls: Array<{ method: string; url: string; body: unknown }> = [];
    const fake = async (url: string, init: RequestInit) => {
      calls.push({ method: String(init.method), url, body: init.body ? JSON.parse(String(init.body)) : null });
      if (init.method === "PUT") return new Response(JSON.stringify({ comment: "Thanks" }), { status: 200 });
      return new Response(JSON.stringify({ reviews: [{ name: "accounts/1/locations/b/reviews/r1", starRating: "FIVE", createTime: "2027-01-01T00:00:00Z", comment: "Great", reviewer: { displayName: "Ana" } }] }), { status: 200 });
    };
    const client = reviewsClient({ token: "t", local: "accounts/1/locations/b", fetch: fake, base: "http://127.0.0.1:3172" });
    const listed = await client.list();
    assert.equal(listed[0]!.id, "accounts/1/locations/b/reviews/r1");
    assert.equal(await client.reply("accounts/1/locations/b/reviews/r1", "Thanks"), "Thanks");
    assert.ok(calls[0]!.url.startsWith("http://127.0.0.1:3172/accounts/1/locations/b/reviews?"));
    assert.equal(calls[1]!.url, "http://127.0.0.1:3172/accounts/1/locations/b/reviews/r1/reply");
    await assert.rejects(client.reply("accounts/1/locations/a/reviews/r9", "Thanks"), (error: unknown) => error instanceof LocalPostsError && error.codigo === "nao_encontrado");
  });
});
