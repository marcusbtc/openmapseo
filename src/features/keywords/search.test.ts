import assert from "node:assert/strict";
import { test } from "node:test";

import { readGoogleAdsResult, measureTrend } from "./google-ads";
import { startGridHref } from "./grid";
import { mergeFolded, sort, runResearch, volumeLookups } from "./search";
import { googleAdsSourceStub } from "./stub";
import { termKey, cityOf, type ResearchRequest, type Series12 } from "./types";
import { addressNeighborhood, commaSeparatedList, MAX_NEIGHBORHOODS, buildVariants } from "./variations";

const city = cityOf("Foz do Iguaçu");
if (!city) throw new Error("A cidade da fixture precisa existir.");

const request: ResearchRequest = {
  service: "  banho   e tosa ",
  perfil: { cidade: city, neighborhoods: [" Centro ", "Jardim América", ""] },
  synonyms: [" pet shop ", ""],
};

test("an empty city does not become a profile", () => {
  assert.equal(cityOf("   "), null);
  assert.equal(cityOf("Foz do Iguaçu"), "Foz do Iguaçu");
});

test("the research uses the fixture and the profile city", async () => {
  const research = await runResearch(request, googleAdsSourceStub());
  assert.equal(research.ok, true);
  if (!research.ok) return;

  assert.equal(research.cidade, "Foz do Iguaçu");
  assert.equal(research.service, "banho e tosa");
  const texts = research.termos.map((term) => term.texto);
  for (const expected of [
    "banho e tosa Foz do Iguaçu",
    "banho e tosa em Foz do Iguaçu",
    "melhor banho e tosa Foz do Iguaçu",
    "banho e tosa Centro",
    "banho e tosa Jardim América",
    "banho e tosa perto de mim",
    "banho e tosa aberto agora",
    "banho e tosa 24 horas",
    "banho e tosa preço",
    "pet shop Foz do Iguaçu",
    "pet shop perto de mim",
    "tosa em Foz do Iguaçu",
    "banho e tosa",
  ]) {
    assert.ok(texts.includes(expected), expected);
  }

  const byText = new Map(research.termos.map((term) => [term.texto, term]));
  const local = byText.get("banho e tosa Foz do Iguaçu");
  assert.ok(local);
  assert.equal(local.origem, "variacao");
  assert.deepEqual(local.volume, { tipo: "numero", valor: 880 });
  assert.equal(local.concorrencia, "media");
  assert.equal(local.tendencia.tipo, "serie");
  if (local.tendencia.tipo === "serie") assert.equal(local.tendencia.heading, "sobe");
  assert.equal(local.boaParaGrade, true);

  const few = byText.get("banho e tosa aberto agora");
  assert.ok(few);
  assert.deepEqual(few.volume, { tipo: "pouca_busca" });
  assert.equal(few.boaParaGrade, false);

  const price = byText.get("banho e tosa preço");
  assert.ok(price);
  assert.equal(price.volume.tipo, "numero");
  assert.equal(price.localIntent, false);
  assert.equal(price.boaParaGrade, false);

  const localIdea = byText.get("tosa em Foz do Iguaçu");
  assert.ok(localIdea);
  assert.equal(localIdea.origem, "ideia_google");
  assert.equal(localIdea.boaParaGrade, true);

  const looseIdea = byText.get("banho e tosa");
  assert.ok(looseIdea);
  assert.equal(looseIdea.origem, "ideia_google");
  assert.equal(looseIdea.boaParaGrade, false);
  assert.deepEqual(looseIdea.volume, { tipo: "numero", valor: 5000 });
});

test("a repeated idea does not come in again", async () => {
  const research = await runResearch(request, googleAdsSourceStub());
  assert.equal(research.ok, true);
  if (!research.ok) return;
  const equalItems = research.termos.filter((term) => term.texto === "banho e tosa Foz do Iguaçu");
  assert.equal(equalItems.length, 1);
  assert.equal(equalItems[0]?.origem, "variacao");
});

test("zero and a missing number become low search", () => {
  const metrics = readGoogleAdsResult([
    { keyword: "sem busca", search_volume: 0, competition: "LOW", monthly_searches: null },
    { keyword: "sem numero", search_volume: null },
  ]);
  assert.equal(metrics[0]?.volume.tipo, "pouca_busca");
  assert.equal(metrics[1]?.volume.tipo, "pouca_busca");
});

test("reads the cost per click when Google Ads has one", () => {
  const metrics = readGoogleAdsResult([
    { keyword: "a", search_volume: 10, cpc: 2.456 },
    { keyword: "b", search_volume: 10, cpc: null },
    { keyword: "c", search_volume: 5 },
  ]);
  assert.deepEqual(metrics.map((metric) => metric.cpc), [2.46, null, null]);
});

test("a synonym equal to the service does not repeat the phrase", async () => {
  const research = await runResearch({ ...request, synonyms: ["banho e tosa"] }, googleAdsSourceStub());
  assert.equal(research.ok, true);
  if (!research.ok) return;
  const equalItems = research.termos.filter((term) => term.texto === "banho e tosa Foz do Iguaçu");
  assert.equal(equalItems.length, 1);
  assert.equal(equalItems[0]?.origem, "variacao");
});

test("a service that already carries the modifier does not repeat it", async () => {
  const itu = cityOf("Itu");
  if (!itu) throw new Error("cidade");
  const research = await runResearch(
    { service: "chaveiro 24 horas", perfil: { cidade: city, neighborhoods: [] }, synonyms: [] },
    googleAdsSourceStub(),
  );
  assert.equal(research.ok, true);
  if (!research.ok) return;
  assert.equal(research.termos.some((term) => term.texto === "chaveiro 24 horas 24 horas"), false);

  const idea = await runResearch(
    { service: "beleza", perfil: { cidade: itu, neighborhoods: [] }, synonyms: [] },
    {
      ideas: () => [{ keyword: "instituto de beleza", search_volume: 5000, competition: "LOW", monthly_searches: null }],
      volume: () => [{ keyword: "instituto de beleza", search_volume: 5000, competition: "LOW", monthly_searches: null }],
    },
  );
  assert.equal(idea.ok, true);
  if (!idea.ok) return;
  const institute = idea.termos.find((term) => term.texto === "instituto de beleza");
  assert.equal(institute?.boaParaGrade, false);

  const duplicate = await runResearch(
    { service: "banho e tosa", perfil: { cidade: city, neighborhoods: [] }, synonyms: [] },
    {
      ideas: () => [
        { keyword: "tosa em Foz do Iguaçu", search_volume: 90, competition: "LOW", monthly_searches: null },
        { keyword: "Tosa  em Foz do Iguaçu", search_volume: 90, competition: "LOW", monthly_searches: null },
      ],
      volume: (input) =>
        input.palavras.map((keyword) => ({ keyword, search_volume: 90, competition: "LOW", monthly_searches: null })),
    },
  );
  assert.equal(duplicate.ok, true);
  if (!duplicate.ok) return;
  const grooms = duplicate.termos.filter((term) => termKey(term.texto) === termKey("tosa em Foz do Iguaçu"));
  assert.equal(grooms.length, 1);
});

test("twelve zeros do not become a trend", () => {
  const zeros = Array.from({ length: 12 }, (_, index) => ({ year: 2025, month: index + 1, search_volume: 0 }));
  const metrics = readGoogleAdsResult([
    { keyword: "banho e tosa", search_volume: 0, competition: "LOW", monthly_searches: zeros },
  ]);
  assert.equal(metrics[0]?.trend.tipo, "sem_tendencia");
  assert.equal(metrics[0]?.volume.tipo, "pouca_busca");
});

test("an empty service does not search", async () => {
  const research = await runResearch({ ...request, service: "   " }, googleAdsSourceStub());
  assert.deepEqual(research, { ok: false, reason: "servico_vazio" });
});

test("the grid link takes the phrase to /app/grid", () => {
  const href = startGridHref({ keyword: "banho e tosa Foz do Iguaçu" });
  const url = new URL(href, "http://local");
  assert.equal(url.pathname, "/app/grid");
  assert.equal(url.searchParams.get("q"), "banho e tosa Foz do Iguaçu");
});

const pure = (neighborhoods: string[], service = "banho e tosa", synonyms: string[] = []) => buildVariants({ service, perfil: { cidade: city, neighborhoods }, synonyms }).map((v) => v.text);

test("the phrases cover city, 'in city', 'best', neighborhood, modifier and synonym", () => {
  assert.deepEqual(pure(["Centro"], "banho e tosa", ["pet shop"]), [
    "banho e tosa Foz do Iguaçu",
    "banho e tosa em Foz do Iguaçu",
    "melhor banho e tosa Foz do Iguaçu",
    "banho e tosa Centro",
    "banho e tosa perto de mim",
    "banho e tosa aberto agora",
    "banho e tosa 24 horas",
    "banho e tosa preço",
    "pet shop Foz do Iguaçu",
    "pet shop perto de mim",
  ]);
});

test("whoever already typed the city, the neighborhood or the modifier does not get them again", () => {
  const withCity = pure(["Centro"], "pet shop Foz do Iguaçu");
  assert.equal(withCity[0], "pet shop Foz do Iguaçu");
  assert.equal(withCity.some((f) => /Iguaçu.*Iguaçu/.test(f)), false);
  assert.equal(withCity.includes("pet shop Foz do Iguaçu em Foz do Iguaçu"), false);
  assert.equal(pure(["Centro"], "pet shop Centro").includes("pet shop Centro Centro"), false);
  assert.equal(pure([], "chaveiro perto de mim").includes("chaveiro perto de mim perto de mim"), false);
  assert.equal(pure([], "pet shop", ["pet shop perto de mim"]).filter((f) => f === "pet shop perto de mim").length, 1);
});

test("neighborhoods: no repeats and 10 at most", () => {
  const many = Array.from({ length: 14 }, (_, i) => `Bairro ${i + 1}`);
  const phrases = pure([...many, "bairro 1", " "]);
  assert.equal(phrases.filter((f) => /^banho e tosa Bairro \d+$/.test(f)).length, MAX_NEIGHBORHOODS);
  assert.equal(commaSeparatedList(" a, b ,, A ,c ").join("|"), "a|b|c");
});

test("the neighborhood comes from the address in Google Maps format, and only there", () => {
  assert.equal(addressNeighborhood("R. Exemplo, 123 - Centro, Foz do Iguaçu - PR, 85851-000", "Foz do Iguaçu"), "Centro");
  assert.equal(addressNeighborhood("Av. Exemplo, 45 - Jardim América, Foz do Iguaçu - PR", "Foz do Iguaçu"), "Jardim América");
  assert.equal(addressNeighborhood("Rua Exemplo 123, Foz do Iguaçu", "Foz do Iguaçu"), null);
  assert.equal(addressNeighborhood("Rua X, 1 - Centro, Curitiba - PR", "Foz do Iguaçu"), null);
  assert.equal(addressNeighborhood(null, "Foz do Iguaçu"), null);
});

test("the trend compares the 3-month average, not two loose months", () => {
  const light: Series12 = [120, 130, 140, 140, 140, 140, 140, 140, 140, 140, 140, 140];
  assert.equal(measureTrend(light).heading, "estavel");
  const flat: Series12 = [140, 142, 138, 141, 139, 140, 143, 137, 140, 141, 139, 142];
  assert.deepEqual(measureTrend(flat).heading, "estavel");
  const rises: Series12 = [80, 90, 100, 110, 120, 140, 160, 180, 200, 240, 300, 420];
  assert.deepEqual(measureTrend(rises), { heading: "sobe", variationPct: 256 });
  const drops: Series12 = [400, 380, 360, 340, 320, 300, 280, 260, 240, 220, 200, 180];
  assert.deepEqual(measureTrend(drops), { heading: "cai", variationPct: -47 });
  const peakOf: Series12 = [10, 10, 10, 10, 10, 10, 10, 10, 500, 10, 10, 10];
  assert.equal(measureTrend(peakOf).heading, "estavel");
  assert.deepEqual(measureTrend([0, 0, 0, 5, 5, 5, 5, 5, 5, 5, 5, 5]), { heading: "sobe", variationPct: null });
});

test("the list goes from highest volume to lowest, with low search last", async () => {
  const research = await runResearch(request, googleAdsSourceStub());
  assert.equal(research.ok, true);
  if (!research.ok) return;
  const values = research.termos.map((t) => (t.volume.tipo === "numero" ? t.volume.valor : -1));
  assert.deepEqual(values, [...values].sort((a, b) => b - a));
  assert.equal(values.at(-1), -1);
  assert.equal(research.termos[0]?.texto, "banho e tosa");
  const tie = sort([
    { ...research.termos[0]!, texto: "b", volume: { tipo: "numero", valor: 5 }, localIntent: false },
    { ...research.termos[0]!, texto: "z", volume: { tipo: "numero", valor: 5 }, localIntent: true },
    { ...research.termos[0]!, texto: "a", volume: { tipo: "numero", valor: 5 }, localIntent: false },
  ]).map((t) => t.texto);
  assert.deepEqual(tie, ["z", "a", "b"]);
});

test("the profile neighborhoods reach the volume source", async () => {
  let seen: readonly string[] | undefined;
  await runResearch(request, {
    ideas: () => [],
    volume: (input) => {
      seen = input.neighborhoods;
      return [];
    },
  });
  assert.deepEqual(seen, [" Centro ", "Jardim América", ""]);
});

const goiania = cityOf("Goiânia");
if (!goiania) throw new Error("A cidade da fixture precisa existir.");

const ACCENT_VOLUMES: Record<string, number | null> = {
  "ultrassom morfologico goiania": 70,
  "ultrassom morfológico goiânia": null,
  "ultrassom morfológico em goiânia": null,
  "ultrassom morfologico em goiania": 20,
  "ultrassom morfologico": 480,
  "ultrassom morfológico": 480,
  "exame morfologico": 90,
  "exame morfológico": null,
};

function accentSource(calls: string[][]) {
  const raw = (keyword: string) => ({ keyword: keyword.toLowerCase(), search_volume: ACCENT_VOLUMES[keyword.toLowerCase()] ?? null, competition: "LOW", monthly_searches: null });
  return {
    ideas: () => ["ultrassom morfologico", "ultrassom morfológico", "exame morfologico", "exame morfológico", "ultrassom morfologico goiania"].map(raw),
    volume: (input: { palavras: readonly string[] }) => {
      calls.push([...input.palavras]);
      return input.palavras.map(raw);
    },
  };
}

test("phrases equal after folding accents and case become one, with the best spelling and the highest volume", async () => {
  const calls: string[][] = [];
  const research = await runResearch({ service: "ultrassom morfológico", perfil: { cidade: goiania, neighborhoods: [] }, synonyms: [] }, accentSource(calls));
  assert.equal(research.ok, true);
  if (!research.ok) return;
  const texts = research.termos.map((term) => term.texto);
  assert.equal(new Set(research.termos.map((term) => term.texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase())).size, texts.length);
  const byText = new Map(research.termos.map((term) => [term.texto, term]));
  assert.deepEqual(byText.get("ultrassom morfológico Goiânia")?.volume, { tipo: "numero", valor: 70 });
  assert.equal(byText.get("ultrassom morfológico Goiânia")?.origem, "variacao");
  assert.deepEqual(byText.get("ultrassom morfológico em Goiânia")?.volume, { tipo: "numero", valor: 20 });
  assert.deepEqual(byText.get("ultrassom morfológico")?.volume, { tipo: "numero", valor: 480 });
  assert.deepEqual(byText.get("exame morfológico")?.volume, { tipo: "numero", valor: 90 });
  for (const gone of ["ultrassom morfologico goiania", "ultrassom morfologico", "exame morfologico"]) assert.equal(byText.has(gone), false, gone);
  assert.equal(texts.filter((text) => /^ultrassom morfol[oó]gico$/.test(text)).length, 1);
  assert.equal(calls.length, 1);
  assert.ok(calls[0]!.includes("ultrassom morfologico em goiania"));
});

test("the folded form only joins the one volume call and never repeats a phrase", () => {
  assert.deepEqual(volumeLookups(["Café Centro", "café centro", "cafe centro", "Pão"]), ["Café Centro", "cafe centro", "Pão", "pao"]);
  const merged = mergeFolded([
    { texto: "exame morfologico", origem: "ideia_google", localIntent: false },
    { texto: "Exame Morfológico", origem: "ideia_google", localIntent: true },
    { texto: "exame morfológico", origem: "variacao", localIntent: false },
  ]);
  assert.deepEqual(merged, [{ texto: "exame morfológico", origem: "variacao", localIntent: true }]);
});
