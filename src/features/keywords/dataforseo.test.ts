import assert from "node:assert/strict";
import { test } from "node:test";

import { IDEAS_ENDPOINT, ENDPOINT_VOLUME, chooseLocation, SourceFailure, dataForSeoSource, MAX_IDEAS, acceptedKeywords, type Call } from "./dataforseo";
import { runResearch } from "./search";
import { cityOf } from "./types";

const city = cityOf("Foz do Iguaçu");
if (!city) throw new Error("cidade");

const LOCATIONS = [
  { location_code: 2076, location_name: "Brazil", location_type: "Country", country_iso_code: "BR" },
  { location_code: 1001686, location_name: "Foz do Iguacu,State of Parana,Brazil", location_type: "City", country_iso_code: "BR" },
  { location_code: 1001700, location_name: "Bom Jesus,State of Piaui,Brazil", location_type: "City", country_iso_code: "BR" },
  { location_code: 1001701, location_name: "Bom Jesus,State of Rio Grande do Sul,Brazil", location_type: "City", country_iso_code: "BR" },
  { location_code: 2600, location_name: "Paraguay", location_type: "Country", country_iso_code: "PY" },
];

const ok = (result: unknown[]) => ({ ok: true, corpo: { status_code: 20000, tasks: [{ status_code: 20000, result }] } });

const mes = (v: number) => Array.from({ length: 12 }, (_, i) => ({ year: 2026, month: i + 1, search_volume: v }));

test("the profile city finds the Google Ads location without accents; a repeated or missing name falls back to the country", () => {
  assert.deepEqual(chooseLocation(LOCATIONS, "Foz do Iguaçu", "BR"), { codigo: 1001686, nivel: "cidade" });
  assert.deepEqual(chooseLocation(LOCATIONS, "Bom Jesus", "br"), { codigo: 2076, nivel: "pais" });
  assert.deepEqual(chooseLocation(LOCATIONS, "Cidade Nenhuma", "BR"), { codigo: 2076, nivel: "pais" });
  assert.deepEqual(chooseLocation(LOCATIONS, "Foz do Iguaçu", "PY"), { codigo: 2600, nivel: "pais" });
  const twice = [
    ...LOCATIONS,
    { location_code: 1001533, location_name: "Salvador,State of Bahia,Brazil", country_iso_code: "BR", location_type: "City" },
    { location_code: 9198184, location_name: "Salvador,Salvador,State of Bahia,Brazil", country_iso_code: "BR", location_type: "City" },
    { location_code: 9250067, location_name: "Salvador,Salvador,State of Bahia,Brazil", country_iso_code: "BR", location_type: "Municipality" },
  ];
  assert.deepEqual(chooseLocation(twice, "Salvador", "BR"), { codigo: 1001533, nivel: "cidade" });
  assert.equal(chooseLocation(LOCATIONS, "Foz do Iguaçu", "AR"), null);
});

test("only keywords Google Ads accepts go to it, without repeats", () => {
  assert.deepEqual(acceptedKeywords([" banho  e tosa ", "Banho e Tosa", "tosa 🐶", "x".repeat(81), "a b c d e f g h i j k", "", "dr. joão d'ávila & cia"]), [
    "banho e tosa",
    "dr. joão d'ávila & cia",
  ]);
});

test("the real research calls locations, ideas and volume with the city location and reads the numbers", async () => {
  const calls: { endpoint: string; corpo: unknown }[] = [];
  const call: Call = async (endpoint, body) => {
    calls.push({ endpoint, corpo: body });
    if (body === undefined) return ok(LOCATIONS);
    if (endpoint === IDEAS_ENDPOINT) {
      return ok(Array.from({ length: 30 }, (_, i) => ({ keyword: `ideia ${i}`, search_volume: 1000 - i, competition: "LOW", monthly_searches: mes(10) })));
    }
    const request = (body as [{ keywords: string[] }])[0];
    return ok(request.keywords.map((keyword) => ({ keyword: keyword.toLowerCase(), search_volume: keyword.includes("Centro") ? 70 : null, competition: "HIGH", monthly_searches: mes(5) })));
  };
  const cache = new Map<string, readonly unknown[]>();
  const levels: string[] = [];
  const source = dataForSeoSource({ chamar: call, pais: "BR", idioma: "pt", locationsCache: cache, onResolveLocation: (l) => levels.push(l.nivel) });
  const research = await runResearch({ service: "banho e tosa", perfil: { cidade: city, neighborhoods: ["Centro"] }, synonyms: [] }, source);
  assert.equal(research.ok, true);
  if (!research.ok) return;

  assert.deepEqual(calls.map((c) => c.endpoint), ["keywords_data/google_ads/locations/br", IDEAS_ENDPOINT, ENDPOINT_VOLUME]);
  const [ideas] = calls[1]!.corpo as [Record<string, unknown>];
  assert.deepEqual(ideas, { keywords: ["banho e tosa", "banho e tosa Foz do Iguaçu"], location_code: 1001686, language_code: "pt", sort_by: "search_volume" });
  assert.equal((calls[2]!.corpo as [{ location_code: number }])[0].location_code, 1001686);
  assert.deepEqual(levels, ["cidade"]);
  assert.equal(cache.get("BR")?.length, LOCATIONS.length);

  assert.equal(research.termos.filter((t) => t.origem === "ideia_google").length, MAX_IDEAS);
  const center = research.termos.find((t) => t.texto === "banho e tosa Centro");
  assert.deepEqual(center?.volume, { tipo: "numero", valor: 70 });
  assert.equal(center?.concorrencia, "alta");
  assert.equal(center?.tendencia.tipo, "serie");
});

test("an API or task error becomes a failure, without invented numbers", async () => {
  const withoutAccount: Call = async () => ({ ok: false, corpo: null, erro: "HTTP 401" });
  const source = dataForSeoSource({ chamar: withoutAccount, pais: "BR", idioma: "pt" });
  await assert.rejects(runResearch({ service: "banho", perfil: { cidade: city, neighborhoods: [] }, synonyms: [] }, source), (e) => e instanceof SourceFailure && e.motivo === "provedor");

  const badTask: Call = async (_endpoint, body) =>
    body === undefined ? ok(LOCATIONS) : { ok: true, corpo: { tasks: [{ status_code: 40501, status_message: "Invalid Field" }] } };
  const other = dataForSeoSource({ chamar: badTask, pais: "BR", idioma: "pt" });
  await assert.rejects(runResearch({ service: "banho", perfil: { cidade: city, neighborhoods: [] }, synonyms: [] }, other), /Invalid Field/);

  const outsideCountry = dataForSeoSource({ chamar: async () => ok(LOCATIONS), pais: "AR", idioma: "es" });
  await assert.rejects(runResearch({ service: "banho", perfil: { cidade: city, neighborhoods: [] }, synonyms: [] }, outsideCountry), (e) => e instanceof SourceFailure && e.motivo === "local");
});
