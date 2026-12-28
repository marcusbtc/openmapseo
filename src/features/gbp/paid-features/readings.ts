import { db } from "@/platform/credits/test-ledger";
import type { PlaceId } from "@/features/pre-analysis/types";

import { aiAnswers, AUSTIN, RIVAL, table, type Business, type PaidFeature, type Save } from "./world";

const { quote } = await import("@/features/gbp/prices");
const { uuidFromKey } = await import("@/features/account-api/idempotency");
const { runAccountAiGrid } = await import("@/features/ai-grid/store");
const { verifyAccount } = await import("@/features/ai-overview/store");
const { verifyAccountCitations } = await import("@/features/citations/store");
const { searchAccountGap } = await import("@/features/competitors/gap-store");
const { searchAccountCompetitors } = await import("@/features/competitors/store");
const { analyzeAccountDomain } = await import("@/features/domain/store");
const { advance, start } = await import("@/features/engines/flow");
const { storeDeps } = await import("@/features/engines/store");
const { runProfileGrid } = await import("@/features/grid/store");
const { readProfileById } = await import("@/features/health/store");
const { createKeywordList, addListVolumes } = await import("@/features/keyword-lists/store");
const { researchKeywords, researchRelated } = await import("@/features/keywords/store");
const { executeSearch } = await import("@/features/leads/run");
const { trackAccount } = await import("@/features/organic-rank/store");
const { askAccountQuestions } = await import("@/features/questions/store");
const { searchAccountBusinesses, writeAccountPreAnalysis } = await import("@/features/pre-analysis/store");
const { liveSentimentDeps } = await import("@/features/sentiment/live");
const { advanceSentiment, runOwnSentiment, startCompetitorSentiment } = await import("@/features/sentiment/run");

const GRID_PINS = 9;
const REVIEWS_READ = 100;
const online = (key: string) => ({ product: `bread ${key}`, country: "US", synonyms: [] });
const target = { mode: null, placeId: RIVAL, cid: null, featureId: null, keyword: "bakery", name: null, hotel: false, limit: REVIEWS_READ, ...AUSTIN };

let paper = true;

const theDocument: Save = {
  name: "the document",
  async refuses(run) {
    paper = false;
    try {
      return await run();
    } finally {
      paper = true;
    }
  },
};

async function printed(): Promise<object> {
  if (!paper) throw new Error("the document has no pages");
  return {};
}

export async function keywordList({ accountId, profileId }: Business): Promise<string> {
  const made = await createKeywordList(accountId, null, { name: "Bread", profileId, country: "US", items: ["bakery austin", "fresh bread"].map((keyword) => ({ keyword, volume: null, cpc: null })) });
  if (!made.ok) throw new Error(made.code);
  return made.list.id;
}

async function oneReview({ accountId, profileId }: Business): Promise<void> {
  await db.googleProfile.update({ where: { id: profileId }, data: { googleLocation: "accounts/1/locations/1" } });
  await db.profileReview.create({ data: { accountId, location: "accounts/1/locations/1", reviewName: "review-1", author: "Ana", stars: 5, text: "Kind staff", reviewedAt: new Date(), syncedAt: new Date() } });
}

export const READINGS = {
  grade: {
    price: quote("gradePontoPremium", GRID_PINS),
    saves: [table("leituras_grade")],
    ready: async ({ accountId, profileId }, key) => async () => (await runProfileGrid(accountId, profileId, { palavra: "bakery", tamanho: 3, chave: key, idioma: "en", level: "premium", trackingId: null })).ok,
  },
  saude: {
    price: quote("saude"),
    saves: [table("leituras_saude")],
    ready: async ({ accountId, profileId }, key) => async () => (await readProfileById(accountId, profileId, key)).ok,
  },
  citacoes: {
    price: quote("citacoes"),
    saves: [table("verificacoes_citacoes")],
    ready: async ({ accountId, profileId }, key) => async () => (await verifyAccountCitations(accountId, key, profileId)).ok,
  },
  dominio: {
    price: quote("dominioVisao") + quote("dominioBacklinks"),
    saves: [table("analises_dominio")],
    ready: async ({ accountId, profileId }, key) => async () => (await analyzeAccountDomain(accountId, { domain: "bella.example", country: "US", key }, profileId)).ok,
  },
  questions: {
    price: quote("questionSearch"),
    saves: [table("question_searches")],
    ready: async ({ accountId, profileId }, key) => async () => (await askAccountQuestions(accountId, profileId, { subject: "sourdough bread", country: "US", key })).ok,
  },
  posicao: {
    price: quote("posicaoOrganica"),
    saves: [table("posicoes_organicas")],
    ready: async ({ accountId, profileId }, key) => async () => {
      const done = await trackAccount(accountId, { profileId, keywords: ["bakery austin"], country: "US", device: "mobile", key, confirmedCost: quote("posicaoOrganica") });
      return done.ok && done.achadas === 1;
    },
  },
  "visao-ia": {
    price: quote("visaoIaBusca") + quote("aiAnswerClaude"),
    saves: [table("verificacoes_ia")],
    ready: async ({ accountId, profileId }, key) => async () => {
      const done = await verifyAccount(accountId, { searches: ["best bakery in austin"], engines: ["google", "claude"], country: "US", key, confirmedCost: quote("visaoIaBusca") + quote("aiAnswerClaude") }, profileId);
      return done.ok && done.cited > 0;
    },
  },
  "ai-grid": {
    price: quote("visaoIaBusca", GRID_PINS),
    saves: [table("ai_grid_runs")],
    ready: async ({ accountId, profileId }, key) => async () =>
      (await runAccountAiGrid(accountId, { prompt: "best bakery near me", engines: ["ai_mode"], size: 3, spacing: null, country: "US", center: AUSTIN, key, confirmedCost: quote("visaoIaBusca", GRID_PINS) }, profileId)).ok,
  },
  concorrentes: {
    price: quote("concorrentes"),
    saves: [table("leituras_concorrentes")],
    ready: async ({ accountId, profileId }, key) => async () => (await searchAccountCompetitors(accountId, key, profileId)).ok,
  },
  lacuna: {
    price: quote("lacunaPalavras"),
    saves: [table("leituras_lacuna")],
    async ready({ accountId, profileId }, key) {
      await searchAccountCompetitors(accountId, "rivals-first", profileId);
      return async () => (await searchAccountGap(accountId, RIVAL, key, profileId)).ok;
    },
  },
  motor: {
    price: quote("categoriasPalavra"),
    saves: [table("analises_motor", { on: ["INSERT"] }), table("analises_motor", { on: ["UPDATE"] })],
    ready: async ({ accountId }, key) => async () => {
      const done = await start({ accountId, motor: "categorias-palavra", alvo: target, chave: key, confirmedCost: quote("categoriasPalavra") }, storeDeps(accountId));
      return done.ok && done.registro.status === "pronta";
    },
  },
  sentiment: {
    price: quote("rascunhoIaNossa"),
    saves: [table("review_sentiments", { on: ["INSERT"] }), table("review_sentiments", { on: ["UPDATE"] })],
    async ready(business, key) {
      aiAnswers("1: staff+");
      await oneReview(business);
      return async () => {
        const done = await runOwnSentiment(business.accountId, business.profileId, { confirmedCost: quote("rascunhoIaNossa"), key }, await liveSentimentDeps(business.accountId));
        return done.ok && done.analysis.status === "ready";
      };
    },
  },
  keywords: {
    price: quote("palavrasLocal"),
    saves: [table("chamadas_provedor")],
    ready: async ({ accountId }, key) => async () => (await researchKeywords(accountId, online(key))).type === "real",
  },
  "keywords-more": {
    price: quote("moreKeywords"),
    saves: [table("chamadas_provedor")],
    async ready({ accountId }, key) {
      await researchKeywords(accountId, online(key));
      return async () => (await researchRelated(accountId, online(key))).ok;
    },
  },
  "keyword-volume": {
    price: quote("palavrasVolume"),
    saves: [table("keyword_lists")],
    async ready(business, key) {
      const list = await keywordList(business);
      return async () => (await addListVolumes(business.accountId, list, null, key)).ok;
    },
  },
  leads: {
    price: quote("leads"),
    saves: [table("buscas_lead")],
    ready: async ({ accountId }, key) => async () => (await executeSearch(accountId, { term: "bakery", city: "Austin", country: "US", limite: 10, chave: uuidFromKey(key) })).ok,
  },
  "business-search": {
    price: quote("businessSearch"),
    saves: [table("chamadas_provedor")],
    ready: async ({ accountId }, key) => async () => (await searchAccountBusinesses(accountId, { name: "Rival Bakery", city: "Austin", country: "US" }, key)).ok,
  },
  "pre-analise": {
    price: quote("preAnaliseRapida"),
    saves: [table("chamadas_provedor"), theDocument],
    ready: async ({ accountId }, key) => async () => (await writeAccountPreAnalysis(accountId, { placeId: "ChIJ-bella-bakery" as PlaceId, profundidade: "rapida", esconderPendencias: false }, key, "en", printed)).ok,
  },
} satisfies Record<string, PaidFeature>;

export const LONG_READINGS = {
  "motor with a queued task": {
    price: quote("avaliacoesPor100"),
    saves: [table("analises_motor", { on: ["INSERT"] }), table("analises_motor", { on: ["UPDATE"] })],
    ready: async ({ accountId }, key) => async () => {
      const deps = storeDeps(accountId);
      const opened = await start({ accountId, motor: "avaliacoes", alvo: target, chave: key, confirmedCost: quote("avaliacoesPor100") }, deps);
      return opened.ok && (await advance(accountId, opened.registro.id, deps))?.status === "pronta";
    },
  },
  "sentiment of a competitor": {
    price: quote("competitorReviewThemes"),
    saves: [table("review_sentiments", { on: ["INSERT"] }), table("review_sentiments", { on: ["UPDATE"] })],
    async ready({ accountId, profileId }, key) {
      aiAnswers("1: staff+");
      return async () => {
        const deps = await liveSentimentDeps(accountId);
        const opened = await startCompetitorSentiment(accountId, profileId, { placeId: RIVAL, name: "Rival Bakery", ...AUSTIN }, { confirmedCost: quote("competitorReviewThemes"), key }, deps);
        return opened.ok && (await advanceSentiment(accountId, opened.analysis.id, deps))?.status === "ready";
      };
    },
  },
} satisfies Record<string, PaidFeature>;
