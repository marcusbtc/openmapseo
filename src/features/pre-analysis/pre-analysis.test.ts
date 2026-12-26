import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createTranslator, type Messages } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PENDING_INCREASES, CURRENT_PRICE } from "@/features/gbp/prices";
import { preAnalysisCopy } from "./copy";
import { generateFromReadings, requestOf } from "./index";
import { printable } from "./pdf-text";
import { charge } from "./price";
import { generate, mergeReadings } from "./report";
import { PreAnalysisResult } from "./result";
import { readStub } from "./stubs";
import { SOURCES } from "./types";

const PLACE = "ChIJpetshopdolago";

function pdfText(pdf: Uint8Array): string {
  const temporaryFolder = mkdtempSync(join(tmpdir(), "pre-analise-"));
  const file = join(temporaryFolder, "report.pdf");
  writeFileSync(file, pdf);
  return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
}

function real(p: ReturnType<typeof request>) {
  return generateFromReadings(p, mergeReadings(p, readStub));
}

function request(depth: "rapida" | "completa", hidePending: boolean) {
  const read = requestOf({ placeId: PLACE, profundidade: depth, esconderPendencias: hidePending });
  assert.equal(read.ok, true);
  if (!read.ok) throw new Error("request");
  return read.request;
}

test("the quick one charges 2 credits and the full one charges 5, with 6 only pending", () => {
  const fast = charge("rapida");
  assert.equal(fast.credits, 2);
  assert.equal(fast.pendingIncrease, null);

  const complete = charge("completa");
  assert.equal(complete.credits, 5);
  assert.equal(complete.pendingIncrease?.credits, 6);
  assert.equal(complete.pendingIncrease?.charged, false);
  assert.notEqual(fast.credits, 6);
  assert.notEqual(complete.credits, 6);
  assert.equal(fast.credits, CURRENT_PRICE.preAnaliseRapida);
  assert.equal(complete.credits, CURRENT_PRICE.preAnaliseCompleta);
  const increase = PENDING_INCREASES.find((row) => row.item === "preAnaliseCompleta");
  assert.equal(increase?.proposed, 6);
  assert.notEqual(complete.credits, increase?.proposed);
});

test("there is no questions source", () => {
  assert.deepEqual(SOURCES, ["business-info", "updates", "reviews", "listings"]);
});

test("the quick one only reads the listing", () => {
  const calls: string[] = [];
  const readings = mergeReadings(request("rapida", false), (source) => {
    calls.push(source);
    return readStub(source, request("rapida", false).placeId);
  });
  assert.deepEqual(calls, ["business-info"]);
  assert.equal(readings.posts, null);
  assert.equal(readings.avaliacoes, null);
  assert.equal(readings.concorrentes, null);
});

test("the full one reads listing, posts, reviews and competitors", () => {
  const calls: string[] = [];
  mergeReadings(request("completa", false), (source, placeId) => {
    calls.push(source);
    return readStub(source, placeId);
  });
  assert.deepEqual(calls, ["business-info", "updates", "reviews", "listings"]);
});

test("the stub returns Pet Shop do Lago without another source", () => {
  const reading = readStub("business-info", request("rapida", false).placeId);
  assert.equal(reading.source, "business-info");
  if (reading.source !== "business-info") return;
  assert.equal(reading.listing.nome, "Pet Shop do Lago");
  assert.equal(reading.listing.faqNoSite, false);
  assert.equal(reading.listing.atributos.length, 0);
});

test("a short Place ID does not become a request", () => {
  const read = requestOf({ placeId: "abc", profundidade: "rapida", esconderPendencias: false });
  assert.equal(read.ok, false);
  if (read.ok) return;
  assert.match(read.message, /Place ID/);
});

test("the quick PDF charges 2 and does not charge 6", () => {
  const { pdf, view, report } = real(request("rapida", false));
  assert.equal(Buffer.from(pdf.subarray(0, 8)).toString("latin1"), "%PDF-1.4");
  const text = pdfText(pdf);
  assert.match(text, /Quick pre-analysis/);
  assert.match(text, /Pet Shop do Lago/);
  assert.match(text, /2 credits/);
  assert.doesNotMatch(text, /6 credits/);
  assert.doesNotMatch(text, /Horário especial na semana da ponte/);
  assert.doesNotMatch(text, /Tosa calma com o Thor/);
  assert.doesNotMatch(text, /Pet Center Três Fronteiras/);
  assert.match(text, /Banho, tosa e ração para cães e gatos/);
  assert.match(text, /No attributes on the profile/);
  assert.match(text, /No FAQ on the site/);
  assert.equal(view.priceNotice, null);
  assert.equal(view.postsSummary, null);
  assert.deepEqual(
    report.checklist.map(({ id, level }) => [id, level]),
    [
      ["faq-no-site", "weak"],
      ["atributos", "weak"],
      ["rating", "good"],
      ["review-count", "good"],
      ["descricao", "good"],
      ["photos", "good"],
      ["cover", "good"],
      ["logo", "good"],
      ["horario", "good"],
      ["phone", "good"],
      ["website", "good"],
      ["name", "good"],
      ["servicos", "good"],
      ["claimed", "good"],
    ],
  );
  assert.equal(report.score, 85);
  assert.match(text, /Score: 85 out of 100/);
  assert.match(text, /2 weak, 0 fair, 12 good/);
  assert.equal(view.segment, null);
});

test("hiding pending items removes the open items only from the PDF", () => {
  const { pdf, view } = generate(request("rapida", true));
  const text = pdfText(pdf);
  assert.match(text, /Banho, tosa e ração para cães e gatos/);
  assert.doesNotMatch(text, /No attributes on the profile/);
  assert.doesNotMatch(text, /No FAQ on the site/);
  assert.doesNotMatch(text, /2 weak/);
  assert.equal(view.checklist.length, 14);
  assert.equal(view.checklist.filter((item) => item.noPdf).length, 2);
});

test("the full PDF brings posts, reviews and competitors and charges 5", () => {
  const { pdf, view } = real(request("completa", false));
  const text = pdfText(pdf);
  assert.match(text, /Full pre-analysis/);
  assert.match(text, /5 credits/);
  assert.doesNotMatch(text, /6 credits/);
  assert.doesNotMatch(text, /is not charged/);
  assert.match(text, /Horário especial na semana da ponte/);
  assert.match(text, /Tosa calma com o Thor/);
  assert.match(text, /Pet Center Três Fronteiras/);
  assert.equal(view.priceNotice, null);
  assert.equal(view.postsSummary, "1 post");
  assert.equal(view.reviewsSummary, "Last 2 of 128 reviews, 1 unanswered");
  assert.match(view.competitorsSummary ?? "", /Pet Center Três Fronteiras/);
  assert.match(text, /Top 10 most reviewed/);
  assert.match(text, /Position 3 by number of reviews, among 5 businesses/);
  assert.match(text, /4 businesses on Google Maps for “Pet shop”/);
  assert.match(view.fileName, /pre-analysis-full-pet-shop-do-lago\.pdf/);
});

test("the sample reading result comes with the notice", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
  const t = createTranslator({ locale: "en", messages, namespace: "app.pre" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  for (const depth of ["rapida", "completa"] as const) {
    const { view } = generate(request(depth, false));
    const html = renderToStaticMarkup(createElement(PreAnalysisResult, { view, t, titleIdValue: "titulo", charged: true, pdf: { download: () => {} }, clientView: false, setClientView: () => {} }));
    assert.ok(html.includes(view.sampleNotice ?? "no notice"));
    assert.ok(html.includes(view.name));
  }
});

test("the sample reading does not say it charged; the receipt only comes with a real source", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
  const t = createTranslator({ locale: "en", messages, namespace: "app.pre" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  for (const depth of ["rapida", "completa"] as const) {
    const { view } = generate(request(depth, false));
    const screen = (v: typeof view) => renderToStaticMarkup(createElement(PreAnalysisResult, { view: v, t, titleIdValue: "titulo", charged: true, pdf: { download: () => {} }, clientView: false, setClientView: () => {} }));
    assert.ok(view.sampleNotice, "the sample Place ID uses the stub");
    assert.doesNotMatch(screen(view), /Charged/);
    assert.doesNotMatch(screen(view), /cx-pre-analysis-receipt/);
    const paid = real(request(depth, false)).view;
    assert.equal(paid.sampleNotice, null);
    assert.ok(screen(paid).includes(`Charged: ${paid.charge}`));
  }
});

test("the sample PDF says nothing was charged; the paid one says it came from Google", () => {
  for (const depth of ["rapida", "completa"] as const) {
    const sample = pdfText(generate(request(depth, false)).pdf);
    assert.match(sample, /Nothing was charged/);
    assert.doesNotMatch(sample, /Charged for this/);
    const paid = pdfText(real(request(depth, false)).pdf);
    assert.match(paid, /Data read from Google/);
    assert.doesNotMatch(paid, /Sample reading/);
  }
});

test("the paid PDF shows accents from other languages, curly quotes and ellipses", () => {
  const p = request("completa", false);
  const readings = mergeReadings(p, readStub);
  const name = "Peluquería Muñoz Größe";
  const { pdf, view } = generateFromReadings(p, {
    ...readings,
    listing: { ...readings.listing, nome: name },
    avaliacoes: [{ data: "2026-12-01", nota: 5, texto: "“Ótimo” — atendimento rápido…", respondida: false }],
  });
  const text = pdfText(pdf);
  assert.match(text, /Peluquería Muñoz Größe/);
  assert.match(text, /“Ótimo” — atendimento rápido…/);
  assert.match(view.fileName, /pre-analysis-full-peluqueria-munoz-gro-e\.pdf/);
  const nonLatin = generateFromReadings(p, { ...readings, listing: { ...readings.listing, nome: "東京ラーメン" } });
  assert.equal(nonLatin.view.fileName, "pre-analysis-full-chijpetshopdolago.pdf");
});

const ENGLISH = /\b(Charged|credits|Rating|Claimed|reviews|unanswered|on the map|First is|Description|Services|Attributes|Hours|No services|No reply|Answered|Phone|Website|Mon|Tue|Sat)\b/;

for (const [language, expected] of [
  ["pt-BR", { charged: "5 créditos", reviews: "Últimas 2 de 128 avaliações, 1 sem resposta", hours: /^seg\.? a sáb\.? 0?8:00–19:00$/, pdf: /Pré-análise completa[\s\S]*Cobrado por esta pré-análise: 5 créditos/ }],
  ["es", { charged: "5 créditos", reviews: "Últimas 2 de 128 reseñas, 1 sin respuesta", hours: /^lun\.? a sáb\.? 8:00–19:00$/, pdf: /Preanálisis completo[\s\S]*Cobrado por este preanálisis: 5 créditos/ }],
] as const) {
  test(`${language}: the paid result and its PDF speak the person's language`, () => {
    const p = request("completa", false);
    const copy = preAnalysisCopy(language);
    const { view, pdf } = generateFromReadings(p, mergeReadings(p, readStub), undefined, copy);
    assert.equal(view.charge, expected.charged);
    assert.equal(view.reviewsSummary, expected.reviews);
    assert.match(view.checklist.find((item) => /Hor/.test(item.label))?.detail ?? "", expected.hours);
    const shown = [view.category, view.rating, view.claimedText, view.charge, view.postsSummary, view.reviewsSummary, view.competitorsSummary, view.score.text, view.score.counts, view.segment?.summary, view.segment?.average, view.segment?.barsLabel, ...view.checklist.flatMap((item) => [item.label, item.levelText, item.why, item.detail])].join(" | ");
    assert.doesNotMatch(shown, ENGLISH);
    const text = pdfText(pdf);
    assert.match(text, expected.pdf);
    assert.match(text, /Tosa calma com o Thor/);
    assert.doesNotMatch(text.replace(/Pet shop/g, ""), ENGLISH);
  });
}

test("English hours use the English clock and group equal days", () => {
  const { view } = real(request("rapida", false));
  assert.match(view.checklist.find((item) => item.label === "Hours")?.detail ?? "", /^Mon–Sat 8:00\sAM–7:00\sPM$/);
});

test("emoji leave the PDF cleanly instead of printing question marks", () => {
  assert.equal(printable("🔎 Procurando por ultrassom? 👶🏽 Olá, futuros pais! ✨1️⃣"), "Procurando por ultrassom? Olá, futuros pais! 1");
  assert.equal(printable("Café “ótimo” — 5★ ©"), "Café “ótimo” — 5 ©");
  const p = request("completa", false);
  const readings = mergeReadings(p, readStub);
  const { pdf } = generateFromReadings(p, { ...readings, posts: [{ data: null, tipo: null, texto: "🎉 Novidade na clínica 👶" }] }, undefined, preAnalysisCopy("pt-BR"));
  const text = pdfText(pdf);
  assert.match(text, /Sem data\. Novidade\. Novidade na clínica/);
  assert.doesNotMatch(text, /\?/);
});

test("known attribute ids are translated and the hint keys exist in every language", () => {
  const p = request("rapida", false);
  const readings = mergeReadings(p, readStub);
  const withAttributes = { ...readings, listing: { ...readings.listing, atributos: ["has_wheelchair_accessible_entrance", "has_some_new_thing"] } };
  const pt = generateFromReadings(p, withAttributes, undefined, preAnalysisCopy("pt-BR")).view;
  assert.equal(pt.checklist.find((item) => item.label === "Atributos")?.detail, "Entrada acessível para cadeirantes, Some new thing");
  const catalogs = ["en", "pt-BR", "es"].map((language) => JSON.parse(readFileSync(new URL(`../../../messages/${language}.json`, import.meta.url), "utf8")) as { app: { pre: { report: { attribute: Record<string, string> } } } });
  const keys = catalogs.map((m) => Object.keys(m.app.pre.report.attribute).sort().join());
  assert.equal(new Set(keys).size, 1);
});
