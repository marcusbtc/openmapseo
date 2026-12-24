import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { runResearch } from "./search";
import { googleAdsSourceStub } from "./stub";
import { cityOf, type SearchTerm } from "./types";
import { KeywordsScreen } from "./screen";
import type { KeywordTexts } from "./copy";

const city = cityOf("Foz do Iguaçu");
if (!city) throw new Error("A cidade da fixture precisa existir.");

const MSG = (loc: string) => (JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as { app: { keywords: KeywordTexts } }).app.keywords;
const PT = MSG("pt-BR");
const EN = MSG("en");
const ES = MSG("es");

const research = await runResearch({ service: "banho e tosa", perfil: { cidade: city, neighborhoods: ["Centro", "Jardim América"] }, synonyms: ["pet shop"] }, googleAdsSourceStub());

function screen(extra: Partial<Parameters<typeof KeywordsScreen>[0]> = {}, texts = PT, locale = "pt-BR") {
  assert.equal(research.ok, true);
  const terms = research.ok ? research.termos : null;
  return renderToStaticMarkup(<KeywordsScreen cidade="Foz do Iguaçu" service="banho e tosa" synonyms="pet shop" neighborhoods="Centro, Jardim América" termos={terms} texts={texts} locale={locale} businessId={null} {...extra} />);
}

function row(html: string, keyword: string): string {
  const start = html.indexOf(`data-keyword="${keyword}"`);
  assert.ok(start >= 0, keyword);
  return html.slice(start, html.indexOf("</tr>", start));
}

test("the three languages have the same keys and none empty", () => {
  const keys = Object.keys(PT).sort();
  assert.deepEqual(Object.keys(EN).sort(), keys);
  assert.deepEqual(Object.keys(ES).sort(), keys);
  for (const t of [PT, EN, ES]) for (const k of keys) assert.ok(t[k]?.trim(), k);
});

test("the result shows sorted phrases, volume, trend and competition", () => {
  const html = screen();
  assert.match(html, /name="service"/);
  assert.match(html, /name="neighborhoods"[^>]*value="Centro, Jardim América"|value="Centro, Jardim América"[^>]*name="neighborhoods"/);
  assert.doesNotMatch(html, /name="cidade"/);
  assert.match(html, /Cidade do perfil/);
  assert.match(html, /href="\/app\/profile"/);

  const local = row(html, "banho e tosa Foz do Iguaçu");
  assert.match(local, /880/);
  assert.match(local, /Subindo \+256%/);
  assert.match(local, /Pico em dezembro/);
  assert.match(local, /Média/);
  assert.match(local, /Boa para a grade/);
  assert.match(local, /href="\/app\/grid\?q=banho\+e\+tosa\+Foz\+do\+Igua(%C3%A7|ç)u"/);

  const few = row(html, "banho e tosa aberto agora");
  assert.match(few, /Pouca busca/);
  assert.doesNotMatch(few, /Boa para a grade/);
  assert.doesNotMatch(few, />0</);

  const price = row(html, "banho e tosa preço");
  assert.match(price, /210/);
  assert.match(price, /Caindo/);
  assert.match(price, /Alta/);
  assert.doesNotMatch(price, /Boa para a grade/);

  const neighborhood = row(html, "banho e tosa Jardim América");
  assert.match(neighborhood, /140/);
  assert.match(neighborhood, /Estável/);
  assert.match(neighborhood, /Boa para a grade/);

  const order = [...html.matchAll(/data-keyword="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(order[0], "banho e tosa");
  assert.equal(order.length, research.ok ? research.termos.length : -1);
  assert.doesNotMatch(html, /Mostrando \d+ de \d+/);
  assert.match(html, /<section class="oml-card"><div class="oml-t-scroll"><table class="oml-t oml-t-tabular oml-t-rowhead oml-t-open oml-t-stack keywords-table">/);
  assert.match(html, /<input class="oml-in"[^>]*name="service"/);
  assert.match(html, /class="oml-btn pk-submit" type="submit"/);
  assert.equal([...html.matchAll(/class="oml-btn[ "]/g)].length, 1);
});

test("every phrase is in the HTML, uncut, and the filter is the person's choice", () => {
  const html = screen();
  const total = research.ok ? research.termos.length : 0;
  assert.ok(total >= 12);
  assert.equal([...html.matchAll(/data-keyword="/g)].length, total);
  assert.match(html, new RegExp(`de ${total} frases`));
  assert.match(html, /data-keywords-search/);
  assert.match(html, /data-keywords-filter="grid"/);
  assert.doesNotMatch(html, /Limpar filtro/);
});

test("there is no price and no 'price pending' on screen", () => {
  const html = screen();
  assert.doesNotMatch(html, /créditos|credits|Price pending|pendente/i);
  assert.doesNotMatch(html, /35|18 cr|50 cr/);
});

test("in English and Spanish nothing stays in Portuguese", () => {
  const en = screen({}, EN, "en");
  assert.match(en, /Rising \+256%/);
  assert.match(en, /Peak in December/);
  assert.match(en, /View on the grid/);
  assert.match(en, /Low search volume/);
  assert.doesNotMatch(en, /Subindo|Pouca busca|Ver na grade|Números de exemplo/);
  const es = screen({}, ES, "es");
  assert.match(es, /Subiendo \+256%/);
  assert.match(es, /Ver en la cuadrícula/);
  assert.match(es, /Poca búsqueda/);
  assert.doesNotMatch(es, /Subindo|Pouca busca|Ver na grade/);
});

test("twelve zeros do not become a trend", () => {
  const term: SearchTerm = {
    texto: "banho e tosa",
    origem: "variacao",
    localIntent: true,
    volume: { tipo: "pouca_busca" },
    tendencia: { tipo: "serie", meses: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], heading: "estavel", variationPct: null, peakMonth: 1 },
    concorrencia: "baixa",
    cpc: null,
    intent: "broad",
    boaParaGrade: false,
  };
  const html = screen({ termos: [term] });
  assert.match(html, /Sem tendência/);
  assert.doesNotMatch(html, /0, 0, 0/);
});

test("a local search without a city leads to the profile and still offers the country search", () => {
  const html = screen({ cidade: null, termos: null, service: "", synonyms: "", neighborhoods: "" });
  assert.match(html, new RegExp(PT.noCity!));
  assert.match(html, /href="\/app\/profile"/);
  assert.match(html, /type="radio" name="market" value="online"/);
  assert.doesNotMatch(html, /\/app\/card/);
  assert.doesNotMatch(html, /<table/);
  assert.doesNotMatch(html, /name="service"/);
});

const COUNTRIES = [
  { id: "BR", name: "Brasil" },
  { id: "PY", name: "Paraguai" },
];

const onlineTerms = (research.ok ? research.termos : []).map((term) => ({ ...term, boaParaGrade: false }));

test("an online search needs no city, asks for the country and shows what each phrase means", () => {
  const html = screen({ market: "online", cidade: null, country: "PY", countries: COUNTRIES, origem: "pais", termos: onlineTerms, businessId: "shop" });
  assert.match(html, /<option value="PY" selected="">Paraguai<\/option>/);
  assert.match(html, /name="service"/);
  assert.doesNotMatch(html, /name="neighborhoods"|Cidade do perfil|Boa para a grade|\/app\/grid/);
  assert.match(html, /no país inteiro: Paraguai/);
  assert.match(html, /banho e tosa · Paraguai/);
  const price = row(html, "banho e tosa preço");
  assert.match(price, /data-intent="buy"[^>]*>Pronto para comprar/);
  assert.match(price, /href="\/app\/rankings\?q=banho\+e\+tosa\+pre(%C3%A7|ç)o"/);
  for (const filter of ["buy", "compare", "learn"]) assert.match(html, new RegExp(`data-keywords-filter="${filter}"`));
});

test("without a business an online result has no rank link, because there is no website to check", () => {
  const html = screen({ market: "online", cidade: null, countries: COUNTRIES, termos: onlineTerms, businessId: null });
  assert.doesNotMatch(html, /\/app\/rankings|Posição do site/);
});

test("the cost per click shows in dollars, or says there is no data", () => {
  const term = { ...onlineTerms[0]!, texto: "tênis", cpc: 1.4 };
  assert.match(row(screen({ termos: [term] }, EN, "en"), "tênis"), /\$1\.40/);
  assert.match(row(screen({ termos: [{ ...term, cpc: null }] }, EN, "en"), "tênis"), /No data/);
});

test("with a city and no service it shows the empty state, without a table", () => {
  const html = screen({ termos: null, service: "" });
  assert.match(html, /name="service"/);
  assert.doesNotMatch(html, /data-keywords=/);
  assert.doesNotMatch(html, /<table/);
  assert.doesNotMatch(html, /Números de exemplo/);
});

test("with Google Ads the text says whether the volume is for the city or the country", () => {
  const actualCity = screen({ origem: "cidade" });
  assert.doesNotMatch(actualCity, /data-example|Números de exemplo/);
  assert.match(actualCity, /data-origin="city"/);
  assert.match(actualCity, new RegExp(PT.realCity!));
  assert.match(screen({ origem: "pais" }), new RegExp(PT.realCountry!.slice(0, 40)));
});

test("a Google Ads failure shows the notice and no table", () => {
  const html = screen({ falha: "provedor" });
  assert.match(html, /data-keywords="failed"/);
  assert.match(html, new RegExp(PT.errorProvider!));
  assert.doesNotMatch(html, /<table|data-example/);
  assert.match(screen({ falha: "limite" }), new RegExp(PT.errorLimit!.slice(0, 40)));
});
