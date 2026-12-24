import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { snapshotFromPreAnalysis } from "@/features/proposals/model";

import { preAnalysisCopy } from "./copy";
import { FIXTURE, SAMPLE_PLACE_ID } from "./fixtures";
import { historyOf, openedPreAnalysis, savedPdf, type SavedRow } from "./history";
import { generateFromReadings } from "./report";
import { requestOf } from "./request";
import { PreAnalysisResult } from "./result";
import type { Depth, Readings } from "./types";

const COPY = preAnalysisCopy("en");
const BRAND = { name: "Agency", footer: null, credit: null };
const FULL: Readings = { ficha: FIXTURE.ficha, posts: FIXTURE.posts, avaliacoes: FIXTURE.avaliacoes, concorrentes: FIXTURE.concorrentes, segment: FIXTURE.segment, readAt: FIXTURE.readAt };

let serial = 0;

function row(change: Partial<SavedRow> = {}, readings: Readings = FULL): SavedRow {
  serial += 1;
  return { id: `s${serial}`, placeId: SAMPLE_PLACE_ID, depth: "completa", dataJson: JSON.stringify(snapshotFromPreAnalysis(readings)), createdAt: new Date("2026-11-20T12:00:00Z"), ...change };
}

function savedBeforeFullReadings(change: Partial<SavedRow> = {}): SavedRow {
  const { reading: _reading, ...older } = snapshotFromPreAnalysis(FULL);
  return row({ dataJson: JSON.stringify(older), ...change });
}

function freshVista(depth: Depth) {
  const read = requestOf({ placeId: SAMPLE_PLACE_ID, profundidade: depth, esconderPendencias: false });
  if (!read.ok) throw new Error(read.mensagem);
  return generateFromReadings(read.pedido, FULL, undefined, COPY).vista;
}

function pdfText(pdf: Uint8Array): string {
  const raw = Buffer.from(pdf).toString("latin1");
  return [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map(([, stream]) => {
      try {
        return inflateSync(Buffer.from(stream, "latin1")).toString("latin1");
      } catch {
        return stream;
      }
    })
    .join("\n");
}

test("a saved full pre-analysis opens with the same score, items, facts and region as the day it ran", () => {
  const opened = openedPreAnalysis(row(), COPY);
  const fresh = freshVista("completa");
  assert.ok(opened);
  assert.equal(opened.depth, "completa");
  assert.equal(opened.vista.profileOnly, false);
  for (const field of ["score", "checklist", "facts", "segment", "readAt", "nome"] as const) assert.deepEqual(opened.vista[field], fresh[field], field);
});

test("a full pre-analysis saved before the readings were kept opens with the profile items and says so", () => {
  const opened = openedPreAnalysis(savedBeforeFullReadings(), COPY);
  assert.ok(opened);
  assert.equal(opened.vista.profileOnly, true);
  assert.equal(opened.vista.profundidade, "completa");
  assert.equal(opened.vista.score.value, freshVista("rapida").score.value);
  assert.equal(opened.vista.segment, null);
  assert.deepEqual(opened.vista.facts.map((fact) => fact.id), ["rating", "reviews", "photos"]);
});

test("an older quick pre-analysis is complete, because it only ever read the profile", () => {
  assert.equal(openedPreAnalysis(savedBeforeFullReadings({ depth: "rapida" }), COPY)?.vista.profileOnly, false);
});

test("the history compares a reading only with the previous one of the same business and type", () => {
  const worse = { ...FULL, ficha: { ...FULL.ficha, telefone: null, site: null } };
  const entries = historyOf([row(), row({ depth: "rapida" }), row({ placeId: "ChIJ-another-place" }), savedBeforeFullReadings(), row({}, worse)], "en");
  assert.equal(entries.length, 5);
  assert.ok((entries[0].change ?? 0) > 0);
  assert.deepEqual(entries.slice(1).map((entry) => entry.change), [null, null, null, null]);
  assert.deepEqual(entries.map((entry) => entry.profileOnly), [false, false, false, true, false]);
});

test("a row that cannot be read is left out of the history", () => {
  assert.deepEqual(historyOf([row({ dataJson: "{" })], "en"), []);
  assert.equal(openedPreAnalysis(row({ dataJson: "{}" }), COPY), null);
});

test("the PDF of a saved pre-analysis does not say it was charged and can leave the open items out", () => {
  const whole = savedPdf(row(), false, BRAND, COPY);
  const hidden = savedPdf(row(), true, BRAND, COPY);
  assert.ok(whole && hidden);
  assert.equal(whole.fileName, "pre-analysis-full-pet-shop-do-lago.pdf");
  assert.doesNotMatch(pdfText(whole.pdf), /Charged for this/);
  assert.match(pdfText(whole.pdf), /No FAQ on the site/);
  assert.doesNotMatch(pdfText(hidden.pdf), /No FAQ on the site/);
});

function screen(clientView: boolean): string {
  const opened = openedPreAnalysis(row(), COPY);
  assert.ok(opened);
  const actions = { pdf: { href: "/pdf" }, proposalHref: "/app/prospect-proposals?from=s1", presentHref: "/present?from=pre%3As1" };
  return renderToStaticMarkup(createElement(PreAnalysisResult, { vista: opened.vista, t: COPY.t, titleIdValue: "title", charged: false, clientView, setClientView: () => {}, ...actions }));
}

test("hiding what to fix keeps the score and the good items and drops every open item from the screen", () => {
  const open = ["FAQ on the site", "Attributes", "Reviews without a reply", "Reviews answered"];
  const [everything, client] = [screen(false), screen(true)];
  for (const text of open) {
    assert.ok(everything.includes(text), text);
    assert.ok(!client.includes(text), text);
  }
  assert.match(client, /items to improve/);
  assert.match(client, /Claimed profile/);
  assert.ok(client.includes("out of 100"));
});

test("the PDF, the proposal and the presentation follow the choice", () => {
  const client = screen(true);
  assert.equal(client.match(/view=client/g)?.length, 4);
  assert.doesNotMatch(screen(false), /view=client/);
});

test("the PDF that hides what to fix says how many items there are and gives none of them away", () => {
  const whole = pdfText(savedPdf(row(), false, BRAND, COPY)!.pdf);
  const client = pdfText(savedPdf(row(), true, BRAND, COPY)!.pdf);
  assert.match(whole, /Every item, from weakest to best/);
  assert.match(whole, /Nearby shops/);
  assert.match(whole, /No reply/);
  assert.match(client, /items to improve/);
  for (const text of [/No reply/, /Horário/, /No FAQ/, /weakest/, /weak,/]) assert.doesNotMatch(client, text);
  for (const text of [whole, client]) assert.doesNotMatch(text, /app\.pre|improve\.|undefined/);
});
