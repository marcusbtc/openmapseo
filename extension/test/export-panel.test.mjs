import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { draw } from "../lib/dom.mjs";
import { clickAllowed, INITIAL_STATE, panelModel, reduce } from "../lib/panel.mjs";
import { EN_TEXTS } from "../lib/popup-model.mjs";

const T = EN_TEXTS;
const LIST = { kind: "list", search: "dentista goiania", cards: [{ rank: 1, title: "A", category: null }], paired: true };
const ITEMS = [{ name: "A" }, { name: "B" }];

function actions(model) {
  return [...model.top.buttons, ...model.buttons].map((button) => button.action);
}

test("a Maps result list offers the export with a cap of 60, up to 120; a profile does not", () => {
  const model = panelModel(INITIAL_STATE, T, LIST);
  assert.ok(actions(model).includes("export"));
  assert.deepEqual(model.top.fields, [{ id: "cap", label: T.panel_export_cap.message, value: 60, min: 1, max: 120 }]);
  const profile = panelModel(INITIAL_STATE, T, { kind: "profile", cid: "1", cards: [] });
  assert.equal(actions(profile).includes("export"), false);
  assert.deepEqual(profile.top, { rows: [], fields: [], buttons: [] });
  assert.equal(reduce(INITIAL_STATE, { kind: "export-cap", cap: "500" }).exportList.cap, 120);
  assert.equal(reduce(INITIAL_STATE, { kind: "export-cap", cap: "20" }).exportList.cap, 20);
});

test("while loading the panel counts the results and offers to stop", () => {
  let state = reduce(INITIAL_STATE, { kind: "export-start" });
  state = reduce(state, { kind: "export-progress", count: 23 });
  const model = panelModel(state, T, LIST);
  assert.ok(model.top.rows.some((row) => row.label === T.panel_export_loading.message && row.value === "23 / 60"));
  assert.deepEqual(actions(model).filter((a) => a.startsWith("export") || a.endsWith("csv") || a.endsWith("leads")), ["export-stop"]);
  assert.deepEqual(model.top.fields, []);
});

test("ready results show the count, a CSV download link and Send to Leads when paired", () => {
  const state = reduce(INITIAL_STATE, { kind: "export-ready", items: ITEMS, csvUrl: "blob:https://www.google.com/1", fileName: "maps-dentista.csv" });
  const model = panelModel(state, T, LIST);
  assert.ok(model.top.rows.some((row) => row.label === T.panel_export_ready.message && row.value === "2"));
  assert.equal(model.rows.some((row) => row.label === T.panel_export_ready.message), false);
  const download = model.top.buttons.find((button) => button.action === "download-csv");
  assert.equal(download.href, "blob:https://www.google.com/1");
  assert.equal(download.download, "maps-dentista.csv");
  assert.equal(download.label, T.panel_export_download.message);
  assert.ok(actions(model).includes("send-leads"));
  assert.ok(actions(model).includes("export"));
  assert.equal(model.top.buttons.find((button) => button.action === "send-leads").primary, true);
  assert.equal(model.top.buttons.find((button) => button.action === "export").primary, false);
  assert.equal(panelModel(INITIAL_STATE, T, LIST).top.buttons.find((button) => button.action === "export").primary, true);
  const unpaired = panelModel(state, T, { ...LIST, paired: false });
  assert.equal(actions(unpaired).includes("send-leads"), false);
  assert.ok(unpaired.top.rows.some((row) => row.label === T.panel_export_pair.message));
  const empty = panelModel(reduce(INITIAL_STATE, { kind: "export-ready", items: [], csvUrl: null, fileName: "x.csv" }), T, LIST);
  assert.ok(empty.top.rows.some((row) => row.label === T.panel_export_none.message));
  assert.equal(actions(empty).includes("download-csv"), false);
  assert.equal(actions(empty).includes("send-leads"), false);
});

test("sending hides the button, a saved list links to Leads, a failure explains itself", () => {
  const ready = reduce(INITIAL_STATE, { kind: "export-ready", items: ITEMS, csvUrl: "blob:x", fileName: "x.csv" });
  const sending = reduce(ready, { kind: "export-sending" });
  assert.ok(panelModel(sending, T, LIST).top.rows.some((row) => row.label === T.panel_export_sending.message));
  assert.equal(actions(panelModel(sending, T, LIST)).includes("send-leads"), false);
  const sent = reduce(sending, { kind: "export-sent", url: "http://localhost:3201/app/leads?list=abc", saved: 2 });
  const model = panelModel(sent, T, LIST);
  assert.ok(model.top.rows.some((row) => row.label === T.panel_export_sent.message && row.value === "2"));
  const open = model.top.buttons.find((button) => button.action === "open-leads");
  assert.equal(open.href, "http://localhost:3201/app/leads?list=abc");
  assert.equal(actions(model).includes("send-leads"), false);
  assert.ok(actions(model).includes("download-csv"));
  const unpaired = reduce(sending, { kind: "notice", code: "revoked" });
  assert.ok(panelModel(unpaired, T, LIST).rows.some((row) => row.label === T.panel_unpaired.message));
  assert.ok(actions(panelModel(unpaired, T, LIST)).includes("send-leads"));
  const reset = reduce(sent, { kind: "export-reset" });
  assert.equal(reset.exportList.phase, "idle");
  assert.equal(reset.exportList.cap, 60);
});

test("only the panel's own export buttons are clickable", () => {
  for (const action of ["export", "export-stop", "download-csv", "send-leads", "open-leads"]) {
    assert.equal(clickAllowed({ owner: "openmapseo", action }), true, action);
    assert.equal(clickAllowed({ owner: "page", action }), false, action);
  }
});

test("the panel draws the export block above the position list, with the cap field and a real download link", () => {
  const dom = new JSDOM("<body></body>");
  const doc = dom.window.document;
  const host = doc.createElement("div");
  doc.body.append(host);
  const typed = [];
  const model = {
    title: "Open Map SEO",
    top: {
      rows: [{ label: "Results ready to export", value: "2" }],
      fields: [{ id: "cap", label: "Results to load, up to 120", value: 60, min: 1, max: 120 }],
      buttons: [{ owner: "openmapseo", action: "download-csv", label: "Download CSV", href: "blob:x", download: "maps.csv" }],
    },
    rows: [{ label: "Position", value: "1. A" }],
    buttons: [],
  };
  draw(host, model, { onInput: (id, value) => typed.push([id, value]) });
  const input = host.shadowRoot.querySelector("input");
  assert.equal(input.type, "number");
  assert.equal(input.value, "60");
  assert.equal(input.max, "120");
  assert.equal(host.shadowRoot.querySelector("label").textContent, "Results to load, up to 120");
  input.value = "20";
  input.dispatchEvent(new dom.window.Event("input"));
  assert.deepEqual(typed, [["cap", "20"]]);
  input.focus();
  draw(host, model, { onInput: () => {} });
  assert.equal(host.shadowRoot.activeElement?.id, "og-field-cap");
  const blocks = Array.from(host.shadowRoot.querySelector("aside").children).map((el) => el.className || el.tagName.toLowerCase());
  assert.deepEqual(blocks, ["og-top", "og-export", "dl", "og-actions"]);
  assert.match(host.shadowRoot.querySelector(".og-export").textContent, /Results ready to export/);
  const link = host.shadowRoot.querySelector(".og-export a");
  assert.equal(link.getAttribute("download"), "maps.csv");
  assert.equal(link.getAttribute("href"), "blob:x");
  assert.equal(link.hasAttribute("target"), false);
});
