import assert from "node:assert/strict";
import test from "node:test";
import { photosOn, parseDate, readDates } from "../lib/photos.mjs";
import { prepareQuestions } from "../lib/questions.mjs";
import { INITIAL_STATE, panelModel, reduce } from "../lib/panel.mjs";
import { EN_TEXTS } from "../lib/popup-model.mjs";
import { FULL_PRICE, QUICK_PRICE } from "../lib/prices.mjs";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { datesOnScreen } from "../lib/page.mjs";

const NOW = Date.UTC(2026, 10, 29);

test("dates stay off until the person turns them on", () => {
  assert.equal(photosOn(undefined), false);
  assert.equal(photosOn(false), false);
  assert.equal(photosOn(true), true);
  const off = readDates({ enabled: false, texts: ["November 2025", "March 2024"], now: NOW });
  assert.deepEqual(off, { enabled: false, photosByMonth: {}, lastYear: 0 });
  const enabled = readDates({ enabled: true, texts: ["November 2025", "março 2024", "2026-11-02"], now: NOW });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.photosByMonth["2025-11"], 1);
  assert.equal(enabled.photosByMonth["2024-03"], 1);
  assert.equal(enabled.photosByMonth["2026-11"], 1);
  assert.equal(enabled.lastYear, 2);
  assert.equal(parseDate("foto.jpg"), null);
});

test("the draft can only be copied", () => {
  const ready = prepareQuestions([{ id: "q1", text: "Aceitam gatos?" }]);
  assert.equal(ready.length, 1);
  assert.equal(ready[0].action, "copy");
  assert.equal("publish" in ready[0], false);
  assert.match(ready[0].draft, /Aceitam gatos\?/);
});

test("the panel shows the current price and hides the photos", () => {
  const request = {
    kind: "profile",
    cid: "99887766",
    placeId: "ChIJpetshopdolago",
    latitude: -25.5163,
    longitude: -54.5854,
    invite: true,
    cards: [],
    questions: [],
  };
  const model = panelModel(INITIAL_STATE, EN_TEXTS, request);
  const labels = model.buttons.map((button) => button.label);
  assert.ok(labels.includes(EN_TEXTS.panel_quick.message));
  assert.ok(labels.includes(EN_TEXTS.panel_full.message));
  assert.equal(labels.includes(EN_TEXTS.panel_photos_on.message), false);
  assert.ok(model.rows.some((row) => row.label === EN_TEXTS.panel_photos_off.message));
  assert.equal(QUICK_PRICE, 2);
  assert.equal(FULL_PRICE, 5);
  const prices = readFileSync(new URL("../../src/features/gbp/prices.ts", import.meta.url), "utf8");
  assert.match(prices, /preAnaliseRapida: credits\(2\)/);
  assert.match(prices, /preAnaliseCompleta: credits\(5\)/);
  const enabled = reduce(INITIAL_STATE, { kind: "enable-photos", enabled: true });
  const withPhotos = panelModel(enabled, EN_TEXTS, request);
  assert.ok(withPhotos.buttons.some((button) => button.action === "photos"));
});

test("the panel states the cost of reading the profile and enables the pre-analysis with the Place ID the reading brought", async () => {
  const { panelModel: model, INITIAL_STATE: initial } = await import("../lib/panel.mjs");
  const { EN_TEXTS: texts } = await import("../lib/popup-model.mjs");
  const { requestWithProfile: requestWithProfile } = await import("../lib/request.mjs");
  const request = { kind: "profile", cid: "100", placeId: null, latitude: -25.5, longitude: -54.5, cards: [] };
  const before = model(initial, texts, request).buttons.map((b) => b.action);
  assert.deepEqual(before, ["read-profile"]);
  const read = model(initial, texts, request).buttons[0];
  assert.match(String(read.label), /0 credits/);
  const after = requestWithProfile(request, { ok: true, placeId: "ChIJpetshopdolago" });
  const actions = model(initial, texts, after).buttons.map((b) => b.action);
  assert.ok(actions.includes("analyze-quick") && actions.includes("analyze-full"));
  assert.equal(actions.includes("open-app"), false);
  assert.equal(requestWithProfile(request, { ok: true, placeId: "<b>x</b>" }).placeId, null);
});

test("on a Maps list the panel counts how many results were numbered", async () => {
  const { panelModel: model, INITIAL_STATE: initial } = await import("../lib/panel.mjs");
  const { EN_TEXTS: texts } = await import("../lib/popup-model.mjs");
  const cards = [{ rank: 1, title: "A", category: null }, { rank: 2, title: "B", category: null }];
  const rows = model(initial, texts, { kind: "list", cards: cards }).rows;
  assert.ok(rows.some((l) => l.label === texts.panel_numbered.message && l.value === "2"));
  const empty = model(initial, texts, { kind: "list", cards: [] }).rows;
  assert.ok(empty.some((l) => l.label === texts.panel_waiting.message));
});

test("the panel warns when the browser is not paired or the app does not answer", () => {
  const [model, initial, red, texts] = [panelModel, INITIAL_STATE, reduce, EN_TEXTS];
  const request = { kind: "profile", cid: "123", cards: [], questions: [] };
  const labels = (state) => model(state, texts, request).rows.map((l) => l.label);
  assert.ok(!labels(initial).includes(texts.panel_unpaired.message));
  const outside = red(initial, { kind: "notice", code: "signedOut" });
  assert.ok(labels(outside).includes(texts.panel_unpaired.message));
  const failed = red(initial, { kind: "notice", code: "response" });
  assert.ok(labels(failed).includes(texts.panel_failed.message));
  const read = red(outside, { kind: "profile", profile: { ok: true } });
  assert.equal(read.notice, null);
});

test("the pre-analysis answer for a real place is written in the panel language and opens the app", async () => {
  const { analysisOf, panelModel: model, reduce: step, INITIAL_STATE: initial } = await import("../lib/panel.mjs");
  const { EN_TEXTS: texts } = await import("../lib/popup-model.mjs");
  const pt = JSON.parse(readFileSync(new URL("../_locales/pt_BR/messages.json", import.meta.url), "utf8"));
  const answer = { ok: true, sample: false, price: 2, view: { name: "Pre-analysis", notice: "Open the app to read this profile from Google. Nothing was charged yet.", charge: "2 credits" } };
  const open = "http://localhost:3000/app/pre-analysis?placeId=ChIJpetshopdolago&depth=quick";
  assert.deepEqual(analysisOf(answer, pt, open), { name: "Pré-análise", rating: null, notice: pt.panel_pre_notice.message, charge: "2 créditos", openUrl: open });
  assert.notEqual(pt.panel_pre_notice.message, texts.panel_pre_notice.message);
  const sample = analysisOf({ ok: true, sample: true, view: { name: "Pet Shop do Lago", rating: 4.6, notice: "Sample", charge: "0" } }, pt, open);
  assert.equal(sample.name, "Pet Shop do Lago");
  const request = { kind: "profile", cid: null, placeId: "ChIJpetshopdolago", latitude: null, longitude: null, cards: [] };
  const state = step(initial, { kind: "analysis", analysis: analysisOf(answer, texts, open) });
  const opener = model(state, texts, request).buttons.find((b) => b.action === "open-app");
  assert.equal(opener?.href, open);
  assert.ok(model(state, texts, request).rows.some((row) => row.label === "2 credits"));
});

test("the date under an open Maps photo is read in the three languages", () => {
  const dom = new JSDOM(
    `<body><div><span>Photo - Aug 2018</span></div><div>Foto - ago. de 2019</div><span>Foto - sept 2020</span><div>Image capture: Oct 2014</div><div>Open until 22:00</div><time datetime="2021-03">Mar 2021</time></body>`,
  );
  const texts = datesOnScreen(dom.window.document);
  assert.deepEqual(texts, ["2021-03", "Aug 2018", "ago. de 2019", "sept 2020"]);
  assert.deepEqual(parseDate("ago. de 2019"), { year: 2019, month: 8 });
  assert.deepEqual(parseDate("Aug 2018"), { year: 2018, month: 8 });
  const counted = readDates({ enabled: true, texts, now: Date.UTC(2021, 5, 1) });
  assert.deepEqual(counted.photosByMonth, { "2021-03": 1, "2018-08": 1, "2019-08": 1, "2020-09": 1 });
  assert.equal(counted.lastYear, 2);
});

test("a revoked or expired pairing asks to pair again instead of blaming the app", () => {
  for (const code of ["revoked", "expired", "signature", "malformed"]) {
    assert.equal(reduce(INITIAL_STATE, { kind: "notice", code }).notice, "signedOut", code);
  }
  assert.equal(reduce(INITIAL_STATE, { kind: "notice", code: "route" }).notice, "failed");
});
