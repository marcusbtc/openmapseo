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
import { printable } from "./pdf";
import { PreAnalysisResult } from "./result";
import { cobrar, FONTES, gerar, gerarDeLeituras, juntarLeituras, lerStub, pedidoDe, rotuloBotao } from "./index";

const PLACE = "ChIJpetshopdolago";

function pdfText(pdf: Uint8Array): string {
  const pasta = mkdtempSync(join(tmpdir(), "pre-analise-"));
  const file = join(pasta, "relatorio.pdf");
  writeFileSync(file, pdf);
  return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
}

function real(p: ReturnType<typeof request>) {
  return gerarDeLeituras(p, juntarLeituras(p, lerStub));
}

function request(depth: "rapida" | "completa", hidePending: boolean) {
  const read = pedidoDe({ placeId: PLACE, profundidade: depth, esconderPendencias: hidePending });
  assert.equal(read.ok, true);
  if (!read.ok) throw new Error("pedido");
  return read.pedido;
}

test("the quick one charges 2 credits and the full one charges 5, with 6 only pending", () => {
  const fast = cobrar("rapida");
  assert.equal(fast.creditos, 2);
  assert.equal(fast.aumentoPendente, null);

  const complete = cobrar("completa");
  assert.equal(complete.creditos, 5);
  assert.equal(complete.aumentoPendente?.creditos, 6);
  assert.equal(complete.aumentoPendente?.charged, false);
  assert.notEqual(fast.creditos, 6);
  assert.notEqual(complete.creditos, 6);
  assert.equal(fast.creditos, CURRENT_PRICE.preAnaliseRapida);
  assert.equal(complete.creditos, CURRENT_PRICE.preAnaliseCompleta);
  const increase = PENDING_INCREASES.find((row) => row.item === "preAnaliseCompleta");
  assert.equal(increase?.proposto, 6);
  assert.notEqual(complete.creditos, increase?.proposto);
});

test("the button shows the current price before the click", () => {
  assert.equal(rotuloBotao("rapida"), "Generate PDF for 2 credits");
  assert.equal(rotuloBotao("completa"), "Generate PDF for 5 credits");
});

test("there is no questions source", () => {
  assert.deepEqual(FONTES, ["business-info", "updates", "reviews", "listings"]);
});

test("the quick one only reads the listing", () => {
  const calls: string[] = [];
  const readings = juntarLeituras(request("rapida", false), (source) => {
    calls.push(source);
    return lerStub(source, request("rapida", false).placeId);
  });
  assert.deepEqual(calls, ["business-info"]);
  assert.equal(readings.posts, null);
  assert.equal(readings.avaliacoes, null);
  assert.equal(readings.concorrentes, null);
});

test("the full one reads listing, posts, reviews and competitors", () => {
  const calls: string[] = [];
  juntarLeituras(request("completa", false), (source, placeId) => {
    calls.push(source);
    return lerStub(source, placeId);
  });
  assert.deepEqual(calls, ["business-info", "updates", "reviews", "listings"]);
});

test("the stub returns Pet Shop do Lago without another source", () => {
  const listing = lerStub("business-info", request("rapida", false).placeId);
  assert.equal(listing.fonte, "business-info");
  if (listing.fonte !== "business-info") return;
  assert.equal(listing.ficha.nome, "Pet Shop do Lago");
  assert.equal(listing.ficha.faqNoSite, false);
  assert.equal(listing.ficha.atributos.length, 0);
});

test("a short Place ID does not become a request", () => {
  const read = pedidoDe({ placeId: "abc", profundidade: "rapida", esconderPendencias: false });
  assert.equal(read.ok, false);
  if (read.ok) return;
  assert.match(read.mensagem, /Place ID/);
});

test("the quick PDF charges 2 and does not charge 6", () => {
  const { pdf, vista, report } = real(request("rapida", false));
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
  assert.equal(vista.priceNotice, null);
  assert.equal(vista.postsSummary, null);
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
  assert.equal(vista.segment, null);
});

test("hiding pending items removes the open items only from the PDF", () => {
  const { pdf, vista } = gerar(request("rapida", true));
  const text = pdfText(pdf);
  assert.match(text, /Banho, tosa e ração para cães e gatos/);
  assert.doesNotMatch(text, /No attributes on the profile/);
  assert.doesNotMatch(text, /No FAQ on the site/);
  assert.doesNotMatch(text, /2 weak/);
  assert.equal(vista.checklist.length, 14);
  assert.equal(vista.checklist.filter((item) => item.noPdf).length, 2);
});

test("the full PDF brings posts, reviews and competitors and charges 5", () => {
  const { pdf, vista } = real(request("completa", false));
  const text = pdfText(pdf);
  assert.match(text, /Full pre-analysis/);
  assert.match(text, /5 credits/);
  assert.doesNotMatch(text, /6 credits/);
  assert.doesNotMatch(text, /is not charged/);
  assert.match(text, /Horário especial na semana da ponte/);
  assert.match(text, /Tosa calma com o Thor/);
  assert.match(text, /Pet Center Três Fronteiras/);
  assert.equal(vista.priceNotice, null);
  assert.equal(vista.postsSummary, "1 post");
  assert.equal(vista.reviewsSummary, "Last 2 of 128 reviews, 1 unanswered");
  assert.match(vista.competitorsSummary ?? "", /Pet Center Três Fronteiras/);
  assert.match(text, /Top 10 most reviewed/);
  assert.match(text, /Position 3 by number of reviews, among 5 businesses/);
  assert.match(text, /4 businesses on Google Maps for “Pet shop”/);
  assert.match(vista.fileName, /pre-analysis-full-pet-shop-do-lago\.pdf/);
});

test("the sample reading result comes with the notice", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
  const t = createTranslator({ locale: "en", messages, namespace: "app.pre" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  for (const depth of ["rapida", "completa"] as const) {
    const { vista } = gerar(request(depth, false));
    const html = renderToStaticMarkup(createElement(PreAnalysisResult, { vista, t, titleIdValue: "titulo", charged: true, pdf: { download: () => {} }, clientView: false, setClientView: () => {} }));
    assert.ok(html.includes(vista.sampleNotice ?? "sem aviso"));
    assert.ok(html.includes(vista.nome));
  }
});

test("the sample reading does not say it charged; the receipt only comes with a real source", () => {
  const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
  const t = createTranslator({ locale: "en", messages, namespace: "app.pre" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  for (const depth of ["rapida", "completa"] as const) {
    const { vista } = gerar(request(depth, false));
    const screen = (v: typeof vista) => renderToStaticMarkup(createElement(PreAnalysisResult, { vista: v, t, titleIdValue: "titulo", charged: true, pdf: { download: () => {} }, clientView: false, setClientView: () => {} }));
    assert.ok(vista.sampleNotice, "o Place ID de exemplo usa o stub");
    assert.doesNotMatch(screen(vista), /Charged/);
    assert.doesNotMatch(screen(vista), /cx-pre-analysis-receipt/);
    const paid = real(request(depth, false)).vista;
    assert.equal(paid.sampleNotice, null);
    assert.ok(screen(paid).includes(`Charged: ${paid.cobranca}`));
  }
});

test("the sample PDF says nothing was charged; the paid one says it came from Google", () => {
  for (const depth of ["rapida", "completa"] as const) {
    const sample = pdfText(gerar(request(depth, false)).pdf);
    assert.match(sample, /Nothing was charged/);
    assert.doesNotMatch(sample, /Charged for this/);
    const paid = pdfText(real(request(depth, false)).pdf);
    assert.match(paid, /Data read from Google/);
    assert.doesNotMatch(paid, /Sample reading/);
  }
});

test("the paid PDF shows accents from other languages, curly quotes and ellipses", () => {
  const p = request("completa", false);
  const readings = juntarLeituras(p, lerStub);
  const name = "Peluquería Muñoz Größe";
  const { pdf, vista } = gerarDeLeituras(p, {
    ...readings,
    ficha: { ...readings.ficha, nome: name },
    avaliacoes: [{ data: "2026-12-01", nota: 5, texto: "“Ótimo” — atendimento rápido…", respondida: false }],
  });
  const text = pdfText(pdf);
  assert.match(text, /Peluquería Muñoz Größe/);
  assert.match(text, /“Ótimo” — atendimento rápido…/);
  assert.match(vista.fileName, /pre-analysis-full-peluqueria-munoz-gro-e\.pdf/);
  const nonLatin = gerarDeLeituras(p, { ...readings, ficha: { ...readings.ficha, nome: "東京ラーメン" } });
  assert.equal(nonLatin.vista.fileName, "pre-analysis-full-chijpetshopdolago.pdf");
});

const ENGLISH = /\b(Charged|credits|Rating|Claimed|reviews|unanswered|on the map|First is|Description|Services|Attributes|Hours|No services|No reply|Answered|Phone|Website|Mon|Tue|Sat)\b/;

for (const [language, expected] of [
  ["pt-BR", { charged: "5 créditos", reviews: "Últimas 2 de 128 avaliações, 1 sem resposta", hours: /^seg\.? a sáb\.? 0?8:00–19:00$/, pdf: /Pré-análise completa[\s\S]*Cobrado por esta pré-análise: 5 créditos/ }],
  ["es", { charged: "5 créditos", reviews: "Últimas 2 de 128 reseñas, 1 sin respuesta", hours: /^lun\.? a sáb\.? 8:00–19:00$/, pdf: /Preanálisis completo[\s\S]*Cobrado por este preanálisis: 5 créditos/ }],
] as const) {
  test(`${language}: the paid result and its PDF speak the person's language`, () => {
    const p = request("completa", false);
    const copy = preAnalysisCopy(language);
    const { vista, pdf } = gerarDeLeituras(p, juntarLeituras(p, lerStub), undefined, copy);
    assert.equal(vista.cobranca, expected.charged);
    assert.equal(vista.reviewsSummary, expected.reviews);
    assert.match(vista.checklist.find((item) => /Hor/.test(item.rotulo))?.detalhe ?? "", expected.hours);
    const shown = [vista.categoria, vista.nota, vista.reivindicado, vista.cobranca, vista.postsSummary, vista.reviewsSummary, vista.competitorsSummary, vista.score.text, vista.score.counts, vista.segment?.summary, vista.segment?.average, vista.segment?.barsLabel, ...vista.checklist.flatMap((item) => [item.rotulo, item.levelText, item.why, item.detalhe])].join(" | ");
    assert.doesNotMatch(shown, ENGLISH);
    const text = pdfText(pdf);
    assert.match(text, expected.pdf);
    assert.match(text, /Tosa calma com o Thor/);
    assert.doesNotMatch(text.replace(/Pet shop/g, ""), ENGLISH);
  });
}

test("English hours use the English clock and group equal days", () => {
  const { vista } = real(request("rapida", false));
  assert.match(vista.checklist.find((item) => item.rotulo === "Hours")?.detalhe ?? "", /^Mon–Sat 8:00\sAM–7:00\sPM$/);
});

test("emoji leave the PDF cleanly instead of printing question marks", () => {
  assert.equal(printable("🔎 Procurando por ultrassom? 👶🏽 Olá, futuros pais! ✨1️⃣"), "Procurando por ultrassom? Olá, futuros pais! 1");
  assert.equal(printable("Café “ótimo” — 5★ ©"), "Café “ótimo” — 5 ©");
  const p = request("completa", false);
  const readings = juntarLeituras(p, lerStub);
  const { pdf } = gerarDeLeituras(p, { ...readings, posts: [{ data: null, tipo: null, texto: "🎉 Novidade na clínica 👶" }] }, undefined, preAnalysisCopy("pt-BR"));
  const text = pdfText(pdf);
  assert.match(text, /Sem data\. Novidade\. Novidade na clínica/);
  assert.doesNotMatch(text, /\?/);
});

test("known attribute ids are translated and the hint keys exist in every language", () => {
  const p = request("rapida", false);
  const readings = juntarLeituras(p, lerStub);
  const withAttributes = { ...readings, ficha: { ...readings.ficha, atributos: ["has_wheelchair_accessible_entrance", "has_some_new_thing"] } };
  const pt = gerarDeLeituras(p, withAttributes, undefined, preAnalysisCopy("pt-BR")).vista;
  assert.equal(pt.checklist.find((item) => item.rotulo === "Atributos")?.detalhe, "Entrada acessível para cadeirantes, Some new thing");
  const catalogs = ["en", "pt-BR", "es"].map((language) => JSON.parse(readFileSync(new URL(`../../../messages/${language}.json`, import.meta.url), "utf8")) as { app: { pre: { report: { attribute: Record<string, string> } } } });
  const keys = catalogs.map((m) => Object.keys(m.app.pre.report.attribute).sort().join());
  assert.equal(new Set(keys).size, 1);
});
