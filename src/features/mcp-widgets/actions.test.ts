import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { gridAnswer, reviewAnswer } from "./fixtures";
import { acting, type FakeElement } from "./view-harness";

const ranks = (card: FakeElement) => card.byClass("pin").map((pin) => pin.textContent);
const rival = { name: "Slice House", ranks: Array.from({ length: 9 }, () => 1) };
const now = { ...gridAnswer(() => 7, { side: 3 }), competitors: [rival], previous: { id: "grid-0", readAt: "2026-11-21T15:00:00.000Z" } };
const before = { ...gridAnswer(() => 2, { side: 3 }), id: "grid-0", readAt: "2026-11-21T15:00:00.000Z", competitors: [rival] };

describe("rank map with actions", () => {
  it("shows who is at the chosen pin, the person's own business too", () => {
    const { card } = acting("rank-map", now);
    card.byKey("pin-1-1").press();
    assert.deepEqual(card.byClass("at-pin")[0]!.byTag("li").map((item) => item.textContent), ["1Slice House", "7Riverside Pizza"]);
    card.byKey("pin-1-1").press();
    assert.equal(card.byClass("at-pin").length, 0);
  });

  it("paints the map with the ranks of a rival", () => {
    const { card } = acting("rank-map", now);
    card.byKey("rival-0").press();
    assert.deepEqual(new Set(ranks(card)), new Set(["1"]));
    assert.match(card.byTag("header")[0]!.textContent, /Slice House/);
  });

  it("asks the server for the map before only once", async () => {
    const { card, sent, lastRequest, settle } = acting("rank-map", now);
    card.byKey("before").press();
    assert.deepEqual(lastRequest("tools/call")!.params, { name: "get_grid", arguments: { id: "grid-0" } });
    await settle({ structuredContent: { id: "grid-0" }, _meta: { "openmapseo/card": before } });
    assert.deepEqual(new Set(ranks(card)), new Set(["2"]));
    card.byKey("now").press();
    assert.deepEqual(new Set(ranks(card)), new Set(["7"]));
    card.byKey("before").press();
    assert.equal(sent.filter((message) => message.method === "tools/call").length, 1);
  });

  it("keeps the map when the one before does not open", async () => {
    const { card, settle } = acting("rank-map", now);
    card.byKey("before").press();
    await settle({ isError: true, content: [{ type: "text", text: "rate_limited: wait" }] });
    assert.deepEqual(new Set(ranks(card)), new Set(["7"]));
    assert.equal(card.byKey("before").attributes.has("disabled"), false);
  });

  it("offers no map before to a host that runs no tools for the card", () => {
    assert.throws(() => acting("rank-map", now, {}).card.byKey("before"));
  });
});

describe("reviews with actions", () => {
  const waiting = { ...reviewAnswer, phase: "awaiting_approval", draft: "Thanks!", replyOnGoogle: null, error: null, publishedAt: null };
  const key = (name: string) => `${name}-${waiting.id}`;

  it("publishes the edited text only after the second press, and tells the model", async () => {
    const { card, sent, lastRequest, settle } = acting("reviews", { total: 1, reviews: [waiting] });
    card.byKey(key("text")).type("Thanks, come back soon!");
    card.byKey(key("publish")).press();
    assert.equal(sent.some((message) => message.method === "tools/call"), false);
    assert.equal(card.byKey(key("text")).value, "Thanks, come back soon!");
    card.byKey(key("publish")).press();
    assert.deepEqual(lastRequest("tools/call")!.params, { name: "approve_review_replies_bulk", arguments: { items: [{ id: waiting.id, text: "Thanks, come back soon!" }], confirm: true } });
    await settle({ structuredContent: { results: [{ id: waiting.id, status: "published", text: "Thanks, come back soon!" }] } });
    assert.match(card.textContent, /Thanks, come back soon!/);
    assert.throws(() => card.byKey(key("publish")));
    assert.match(JSON.stringify(lastRequest("ui/update-model-context")!.params), /come back soon/);
  });

  it("sends the code of the server for the reply that the person has just confirmed, once", async () => {
    const { card, sent, lastRequest, settle } = acting("reviews", { total: 1, reviews: [waiting] });
    card.byKey(key("publish")).press();
    card.byKey(key("publish")).press();
    const asked = { isError: true, content: [{ type: "text", text: "confirmation_required: Nothing was done yet." }], _meta: { "openmapseo/approval": "code-1" } };
    await settle(asked);
    assert.deepEqual(lastRequest("tools/call")!.params, { name: "approve_review_replies_bulk", arguments: { items: [{ id: waiting.id, text: "Thanks!" }], confirm: true, confirm_code: "code-1" } });
    await settle(asked);
    assert.equal(sent.filter((message) => message.method === "tools/call").length, 2);
    assert.match(card.textContent, /confirmation_required/);
  });

  it("goes back to the text without publishing, and does not publish an empty reply", () => {
    const { card, sent } = acting("reviews", { total: 1, reviews: [waiting] });
    card.byKey(key("publish")).press();
    card.byKey(key("back")).press();
    card.byKey(key("text")).type("   ");
    card.byKey(key("publish")).press();
    card.byKey(key("publish")).press();
    assert.equal(sent.some((message) => message.method === "tools/call"), false);
  });

  it("says why Google refused and keeps the text", async () => {
    const { card, settle } = acting("reviews", { total: 1, reviews: [waiting] });
    card.byKey(key("publish")).press();
    card.byKey(key("publish")).press();
    await settle({ structuredContent: { results: [{ id: waiting.id, status: "failed", text: null, error: { code: "g_token", message: "Connect Google again." } }] } });
    assert.match(card.textContent, /Connect Google again\./);
    assert.equal(card.byKey(key("text")).value, "Thanks!");
  });

  it("only shows the draft in a host that runs no tools for the card", () => {
    const { card } = acting("reviews", { total: 1, reviews: [waiting] }, {});
    assert.deepEqual(card.byTag("button").concat(card.byTag("textarea")), []);
    assert.match(card.textContent, /Thanks!/);
  });
});
