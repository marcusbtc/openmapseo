import assert from "node:assert/strict";
import { test } from "node:test";

import { IDEAS_ENDPOINT, ENDPOINT_VOLUME, type Call } from "./dataforseo";
import { searchIntent } from "./intent";
import { closestIdeas, countrySource, MAX_ONLINE_IDEAS, onlineMarket, onlinePhrases, runOnlineResearch } from "./online";

type Sent = { endpoint: string; task: Record<string, unknown> };

const IDEAS = [
  { keyword: "marketplace", search_volume: 90000, competition: "LOW", cpc: 0.1 },
  { keyword: "tenis nike", search_volume: 50000, competition: "HIGH", cpc: 1.236 },
  { keyword: "loja de tênis perto de mim", search_volume: 700, competition: "MEDIUM", cpc: null },
];

function recorder(sent: Sent[]): Call {
  return async (endpoint, body) => {
    const [task] = body as [Record<string, unknown>];
    sent.push({ endpoint, task });
    const result = endpoint === IDEAS_ENDPOINT ? IDEAS : (task.keywords as string[]).map((keyword) => ({ keyword, search_volume: keyword === "tenis nike" ? 50000 : 300, competition: "LOW", cpc: 0.5 }));
    return { ok: true, corpo: { tasks: [{ status_code: 20000, result }] } };
  };
}

test("an online research asks for the whole country and never writes a city", async () => {
  const sent: Sent[] = [];
  const market = onlineMarket("BR");
  assert.ok(market);
  const research = await runOnlineResearch({ product: " tênis  de corrida ", country: "BR", synonyms: ["calçado esportivo"] }, market.language, countrySource(recorder(sent), market));
  assert.ok(research.ok);
  assert.deepEqual(sent.map((call) => call.endpoint), [IDEAS_ENDPOINT, ENDPOINT_VOLUME]);
  for (const { task } of sent) assert.deepEqual([task.location_code, task.language_code], [2076, "pt"]);
  assert.deepEqual(sent[0]!.task.keywords, ["tênis de corrida", "calçado esportivo"]);
  assert.equal(research.cidade, null);
  assert.equal(research.service, "tênis de corrida");
  const texts = research.termos.map((term) => term.texto);
  for (const expected of ["tênis de corrida", "comprar tênis de corrida", "tênis de corrida preço", "tênis de corrida frete grátis", "calçado esportivo preço"]) assert.ok(texts.includes(expected), expected);
  assert.equal(research.termos.some((term) => term.boaParaGrade), false);
  assert.equal(research.termos.find((term) => term.texto === "loja de tênis perto de mim")?.localIntent, true);
  assert.equal(research.termos.find((term) => term.texto === "tenis nike")?.cpc, 0.5);
  assert.equal(texts[0], "tenis nike");
});

test("the buying words follow the language of the country", () => {
  assert.ok(onlinePhrases("zapatillas", [], "es").includes("zapatillas envío gratis"));
  assert.ok(onlinePhrases("running shoes", [], "en").includes("cheap running shoes"));
  assert.deepEqual(onlinePhrases("Laufschuhe", ["Sneaker"], null), ["Laufschuhe", "Sneaker"]);
  assert.equal(onlinePhrases("comprar tênis", [], "pt").includes("comprar comprar tênis"), false);
});

test("a country that speaks another language is asked without a language, and one without data is refused", async () => {
  assert.deepEqual(onlineMarket("PY"), { location: 2600, language: "es" });
  assert.deepEqual(onlineMarket("US"), { location: 2840, language: "en" });
  const germany = onlineMarket("DE");
  assert.deepEqual(germany, { location: 2276, language: null });
  assert.equal(onlineMarket("CU"), null);
  assert.equal(onlineMarket("Brazil"), null);
  const sent: Sent[] = [];
  await countrySource(recorder(sent), germany!).volume(["Laufschuhe"]);
  assert.equal("language_code" in sent[0]!.task, false);
});

test("ideas that share a word with the product come before the others", () => {
  assert.deepEqual(closestIdeas(IDEAS, ["tênis"]).map((idea) => idea.keyword), ["tenis nike", "loja de tênis perto de mim", "marketplace"]);
  assert.equal(closestIdeas(Array.from({ length: 200 }, (_, i) => ({ keyword: `idea ${i}` })), ["x"]).length, MAX_ONLINE_IDEAS);
});

test("a product Google Ads cannot measure stops before any call", async () => {
  const sent: Sent[] = [];
  assert.deepEqual(await runOnlineResearch({ product: "???", country: "BR", synonyms: [] }, "pt", countrySource(recorder(sent), { location: 2076, language: "pt" })), { ok: false, reason: "servico_vazio" });
  assert.deepEqual(sent, []);
});

test("the words of a phrase tell what the shopper wants", () => {
  for (const [keyword, intent] of [
    ["tênis de corrida preço", "buy"],
    ["zapatillas envío gratis", "buy"],
    ["how much are running shoes", "buy"],
    ["melhor tênis de corrida", "compare"],
    ["nike vs adidas", "compare"],
    ["como lavar tênis", "learn"],
    ["running shoes size chart", "learn"],
    ["tênis", "broad"],
    ["crop top", "broad"],
  ] as const) assert.equal(searchIntent(keyword), intent, keyword);
});
