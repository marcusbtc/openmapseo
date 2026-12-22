import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { rankBand } from "@/features/grid/model";
import { competitorsRead, gridAnswer, HOSTILE_NAME, HOSTILE_TEXT, postAnswer, reviewAnswer } from "./fixtures";
import { answered, openCard, type FakeElement } from "./view-harness";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { actionByName } = await import("@/features/account-api/tools");

const BAND_IN_APP = { topo: "top", meio: "middle", fundo: "bottom", fora: "outside" };

const bands = (card: FakeElement) => card.byClass("pin").map((pin) => pin.attributes.get("data-band"));
const values = (card: FakeElement) => card.byClass("value").map((value) => value.textContent);
const statusOf = (card: FakeElement) => card.byClass("status").map((status) => [status.textContent, status.attributes.get("data-tone")]);

function showsOnlyText(card: FakeElement, ...texts: string[]) {
  for (const text of texts) assert.ok(card.textContent.includes(text), `missing ${text}`);
  assert.deepEqual(card.all((element) => ["script", "iframe", "img", "b"].includes(element.tag) && texts.some((text) => element.textContent.includes(text))), []);
  assert.deepEqual(card.byTag("script").concat(card.byTag("iframe"), card.byTag("img")), []);
}

describe("fixtures", () => {
  it("have the shape the tools declare", () => {
    const review = { ...reviewAnswer };
    for (const [tool, answer] of [["get_grid", gridAnswer(() => 1)], ["get_competitors", { credits: 5, latest: { readAt: "2026-12-21T15:00:00.000Z", ...competitorsRead } }], ["get_review", review], ["get_post", postAnswer]] as const) {
      const parsed = actionByName(tool)!.output.safeParse(answer);
      assert.ok(parsed.success, `${tool} ${JSON.stringify(parsed.error?.issues[0])}`);
      assert.deepEqual(parsed.data, answer, tool);
    }
  });
});

describe("host connection", () => {
  it("introduces itself, waits for the host and then says it is ready", () => {
    const { sent, handshake } = openCard("rank-map");
    assert.deepEqual(sent.map((message) => message.method), ["ui/initialize"]);
    assert.deepEqual(sent[0]!.params, { appInfo: { name: "openmapseo-rank-map", version: "1.0.0" }, appCapabilities: {}, protocolVersion: "2026-01-26" });
    handshake();
    assert.deepEqual(sent.slice(1).map((message) => [message.method, message.params]), [["ui/notifications/initialized", undefined], ["ui/notifications/size-changed", { height: 120 }]]);
  });

  it("answers teardown and refuses other requests", () => {
    const { sent, post } = openCard("post");
    post({ id: 7, method: "ui/resource-teardown", params: {} });
    post({ id: 8, method: "tools/call", params: {} });
    assert.deepEqual(sent.slice(1).map(({ id, result, error }) => ({ id, result, code: error?.code })), [{ id: 7, result: {}, code: undefined }, { id: 8, result: undefined, code: -32601 }]);
  });

  it("ignores a message that does not come from the host", () => {
    const { card, post } = openCard("post");
    post({ method: "ui/notifications/tool-result", params: { structuredContent: postAnswer } }, { other: "window" });
    assert.doesNotMatch(card.textContent, /Two for one/);
  });

  it("follows the theme and the language of the host, and keeps the rest of the context on a partial change", () => {
    const { card, page, notify, handshake } = openCard("reviews", { theme: "dark", locale: "pt-BR", timeZone: "America/Sao_Paulo" });
    handshake();
    notify("tool-result", { structuredContent: reviewAnswer });
    assert.equal(page.dataset.theme, "dark");
    assert.equal(page.lang, "pt-BR");
    assert.match(card.textContent, /Aguardando aprovação/);
    notify("host-context-changed", { theme: "light" });
    assert.equal(page.dataset.theme, "light");
    assert.match(card.textContent, /Aguardando aprovação/);
    notify("host-context-changed", { locale: "en-GB" });
    assert.match(card.textContent, /Waiting for approval/);
  });

  it("uses the browser language when the host sends none and English when it has no translation", () => {
    assert.match(answered("reviews", reviewAnswer, {}, { theme: "light" }).textContent, /Esperando aprobación/);
    assert.match(answered("reviews", reviewAnswer, {}, { locale: "de-DE" }).textContent, /Waiting for approval/);
    assert.match(answered("reviews", reviewAnswer, {}, { locale: "not a locale" }).textContent, /Waiting for approval/);
  });

  it("says when the call failed, was cancelled or had nothing to show", () => {
    const after = (method: string, params: object) => {
      const { card, handshake, notify } = openCard("competitors");
      handshake();
      notify(method, params);
      return card.textContent;
    };
    assert.match(after("tool-result", { isError: true, content: [{ type: "text", text: "no_city: Set the city first." }], _meta: { error: { code: "no_city", message: "Set the city first." } } }), /The data did not come.*Set the city first\./);
    assert.match(after("tool-result", { isError: true, content: [{ type: "text", text: "no_city: Set the city first." }] }), /no_city: Set the city first\./);
    assert.match(after("tool-cancelled", { reason: "user" }), /cancelled/);
    assert.match(after("tool-result", { content: [] }), /The answer is in the text/);
    assert.match(after("tool-result", { structuredContent: { unexpected: true } }), /The answer is in the text/);
  });
});

describe("rank map", () => {
  it("shows the average, the share in the top 3 and a 7 km radius for 15 x 15 pins 1 km apart", () => {
    const card = answered("rank-map", gridAnswer((row, column) => 1 + Math.abs(row - 7) + Math.abs(column - 7), { side: 15 }));
    assert.equal(card.byClass("pin").length, 225);
    assert.equal(values(card)[1], "6%");
    assert.equal(values(card)[2], "7 km");
    assert.match(card.textContent, /13 of 225 pins/);
    assert.match(card.textContent, /225 pins, 1 km apart/);
    assert.match(card.textContent, /Riverside Pizza/);
  });

  it("colors each pin with the band the app uses", () => {
    const ranks = [1, 3, 4, 10, 11, 20, null, 25, 100];
    const card = answered("rank-map", gridAnswer((row, column) => ranks[row * 3 + column]!, { side: 3, level: "ultra" }));
    assert.deepEqual(bands(card), ranks.map((rank) => BAND_IN_APP[rankBand(rank)]));
    assert.deepEqual(card.byClass("pin").map((pin) => pin.textContent), ["1", "3", "4", "10", "11", "20", "100+", "25", "100"]);
  });

  it("reads every pin to a screen reader", () => {
    const card = answered("rank-map", gridAnswer((row, column) => (row === 0 && column === 0 ? null : 2), { side: 3 }));
    const lines = card.byClass("unseen")[0]!.children.map((line) => (line as FakeElement).textContent);
    assert.equal(lines.length, 9);
    assert.deepEqual(lines.slice(0, 2), ["Row 1, column 1, outside the top 20", "Row 1, column 2, rank 2"]);
    assert.match(card.byClass("map")[0]!.attributes.get("aria-label")!, /Average position 4\.1 Pins in the top 3 89%/);
  });

  it("says not found instead of an average when no pin has the business", () => {
    const card = answered("rank-map", gridAnswer(() => null));
    assert.equal(values(card)[0], "Not found");
    assert.equal(values(card)[1], "0%");
    assert.deepEqual(new Set(bands(card)), new Set(["outside"]));
  });

  it("marks the business on its pin, between pins on an even side and away from a moved centre", () => {
    const at = (card: FakeElement) => card.byClass("business").map((dot) => [dot.properties.get("left"), dot.properties.get("top")]);
    const onPin = answered("rank-map", gridAnswer(() => 5));
    assert.equal(onPin.byClass("pin").findIndex((pin) => pin.attributes.has("data-business")), 24);
    assert.deepEqual(at(onPin), []);
    assert.match(onPin.byClass("legend")[0]!.textContent, /Your business/);
    assert.deepEqual(at(answered("rank-map", gridAnswer(() => 5, { side: 4 }))), [["50%", "50%"]]);
    const moved = answered("rank-map", gridAnswer(() => 5, { gridCenter: { latitude: 30.2672 + 2.5 / 111.32, longitude: -97.7431 } }));
    assert.match(moved.textContent, /Grid centred 2\.5 km from the business/);
    assert.ok(Math.abs(Number.parseFloat(at(moved)[0]![1]!) - (6 / 7) * 100) < 0.1);
    const far = answered("rank-map", gridAnswer(() => 5, { gridCenter: { latitude: 30.9, longitude: -97.7431 } }));
    assert.deepEqual(at(far), []);
    assert.doesNotMatch(far.byClass("legend")[0]!.textContent, /Your business/);
  });

  it("shows the planned pins while the grid runs and the credits it cost after", () => {
    const { card, handshake, notify } = openCard("rank-map");
    handshake();
    notify("tool-input", { arguments: { keyword: "pizza near me", size: 15, spacing_km: 1 } });
    assert.match(card.textContent, /Searching Google Maps at each pin…/);
    assert.equal(card.byClass("pin").length, 225);
    assert.deepEqual(values(card), ["7 km"]);
    notify("tool-result", { structuredContent: { creditsCharged: 75, repeated: false, id: "grid-1" } });
    assert.deepEqual(statusOf(card), [["Grid ready", "good"]]);
    assert.deepEqual(values(card), ["7 km", "75"]);
    assert.equal(card.byClass("pin").length, 0);
  });

  it("plans the pins a person picked and the defaults of the tool", () => {
    const plan = (input: object) => {
      const { card, handshake, notify } = openCard("rank-map");
      handshake();
      notify("tool-input", { arguments: { keyword: "pizza", ...input } });
      return [card.byClass("pin").length, values(card)[0]];
    };
    assert.deepEqual(plan({}), [49, "3 km"]);
    assert.deepEqual(plan({ pins: [[0, 0], [-2, 0], [1, 1]], spacing_km: 0.5 }), [3, "1 km"]);
    assert.deepEqual(plan({ size: 100000 }), [0, undefined]);
  });

  it("shows a hostile business name and keyword as text", () => {
    showsOnlyText(answered("rank-map", gridAnswer(() => 1, { side: 3, profileName: HOSTILE_NAME, keyword: HOSTILE_TEXT })), HOSTILE_NAME, HOSTILE_TEXT);
  });
});

describe("competitor list", () => {
  const latest = (changes: object = {}) => ({ credits: 5, latest: { readAt: "2026-12-21T15:00:00.000Z", ...competitorsRead, ...changes } });
  const names = (card: FakeElement) => card.byClass("place").map((place) => [place.byClass("rank")[0]!.textContent, place.byClass("name")[0]!.children[0]]);

  it("puts the business in its place among the others", () => {
    const card = answered("competitors", latest());
    assert.deepEqual(names(card), [["1", "Corner Slice"], ["2", "Riverside Pizza"], ["3", HOSTILE_NAME]]);
    assert.match(card.textContent, /Pizza restaurant in Austin/);
    assert.match(card.textContent, /4\.6★\(1,312\)/);
    assert.match(card.textContent, /No rating/);
    assert.deepEqual(names(answered("competitors", { creditsCharged: 5, repeated: false, ...competitorsRead })), names(card));
  });

  it("says the business is not in the results instead of giving it a place", () => {
    const card = answered("competitors", latest({ you: { ...competitorsRead.you, rank: null } }));
    assert.deepEqual(names(card).at(-1), ["–", "Riverside Pizza"]);
    assert.match(card.textContent, /Not in the 20 results/);
  });

  it("says when there was no search or no other business", () => {
    assert.match(answered("competitors", { credits: 5, latest: null }).textContent, /No competitor search yet/);
    assert.match(answered("competitors", latest({ competitors: [] })).textContent, /no other business/);
  });

  it("shows a hostile name and address as text", () => {
    showsOnlyText(answered("competitors", latest()), HOSTILE_NAME, HOSTILE_TEXT);
  });
});

describe("reviews", () => {
  it("shows the draft and that it waits for approval", () => {
    const card = answered("reviews", reviewAnswer);
    assert.deepEqual(statusOf(card), [["Waiting for approval", "pending"]]);
    assert.match(card.textContent, /Dana.*Good crust, slow service\..*Draft reply.*We added a second oven\./);
    assert.equal(card.byClass("stars")[0]!.attributes.get("aria-label"), "4 of 5");
  });

  it("names the status of each phase", () => {
    const status = (changes: object) => statusOf(answered("reviews", { ...reviewAnswer, ...changes }))[0];
    assert.deepEqual(status({ phase: "no_draft", draft: null }), ["No reply on Google", "pending"]);
    assert.deepEqual(status({ phase: "no_draft", draft: null, replyOnGoogle: "Thanks" }), ["Published on Google", "good"]);
    assert.deepEqual(status({ phase: "approved" }), ["Approved", "good"]);
    assert.deepEqual(status({ phase: "publishing" }), ["Publishing", "pending"]);
    assert.deepEqual(status({ phase: "published", publishedAt: "2026-12-21T12:00:00.000Z" }), ["Published on Google", "good"]);
    assert.deepEqual(status({ phase: "failed", error: { code: "google_rejected", text: "Too long" } }), ["Failed", "bad"]);
  });

  it("keeps the live reply and the new draft apart", () => {
    const labels = (changes: object) => answered("reviews", { ...reviewAnswer, ...changes }).byClass("label").map((label) => label.textContent);
    assert.deepEqual(labels({ replyOnGoogle: "Thanks" }), ["Reply on Google", "Draft reply"]);
    assert.deepEqual(labels({ phase: "approved" }), ["Approved reply"]);
    assert.deepEqual(labels({ phase: "published" }), ["Reply on Google"]);
    assert.deepEqual(labels({ phase: "no_draft", draft: null }), []);
  });

  it("lists ten reviews at most and says how many match", () => {
    const list = (count: number, extra: object = {}) => answered("reviews", { total: count, reviews: Array.from({ length: count }, (_, index) => ({ ...reviewAnswer, id: `r${index}` })), ...extra });
    assert.equal(list(12).byClass("review").length, 10);
    assert.match(list(12).textContent, /10 of 12/);
    assert.match(list(0).textContent, /No reviews match/);
    assert.match(list(0, { needsSync: true }).textContent, /not fetched from Google yet/);
  });

  it("shows a hostile review as text", () => {
    showsOnlyText(answered("reviews", { ...reviewAnswer, author: HOSTILE_NAME, text: HOSTILE_TEXT, draft: HOSTILE_TEXT, profile: { id: "p", name: HOSTILE_NAME } }), HOSTILE_NAME, HOSTILE_TEXT);
  });
});

describe("post preview", () => {
  it("shows the photo, the text, the button and when it goes out in the time zone of the schedule", () => {
    const card = answered("post", postAnswer);
    assert.deepEqual(statusOf(card), [["Scheduled", "good"]]);
    assert.match(card.textContent, /Goes out Dec 29, 2026, 9:00\sAM \(America\/Chicago\)/);
    assert.equal(card.byTag("img")[0]!.attributes.get("src"), postAnswer.imageUrl);
    assert.match(card.textContent, /Offer.*Two for one on Tuesdays.*Bring a friend\.\nThe second pizza is on us\..*Order.*order\.example\.com/s);
  });

  it("shows a draft with no photo and no button", () => {
    const card = answered("post", { ...postAnswer, status: "draft", phase: "draft", approvedAt: null, schedule: null, imageUrl: null, cta: { kind: "none", url: null } });
    assert.deepEqual(statusOf(card), [["Draft", "pending"]]);
    assert.match(card.textContent, /Planned for Dec 29, 2026/);
    assert.deepEqual([card.byTag("img").length, card.byClass("cta").length], [0, 0]);
  });

  it("reads the post inside the answer of write_post_draft and gives the reason of a failure", () => {
    const failed = { ...postAnswer, status: "failed", schedule: { ...postAnswer.schedule, error: { code: "google_rejected", text: "Photo too small" } } };
    const card = answered("post", { creditsCharged: 1, repeated: false, post: failed });
    assert.deepEqual(statusOf(card), [["Failed", "bad"]]);
    assert.match(card.textContent, /Photo too small/);
  });

  it("shows hostile text as text", () => {
    showsOnlyText(answered("post", { ...postAnswer, title: HOSTILE_NAME, text: HOSTILE_TEXT, imageUrl: null, cta: { kind: "learn_more", url: "javascript:alert(1)" } }), HOSTILE_NAME, HOSTILE_TEXT);
  });
});
