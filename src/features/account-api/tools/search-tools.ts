import "server-only";

import { z } from "zod";

import { clearEngines, runCost as aiOverviewCost } from "@/features/ai-overview/check";
import { SENTIMENTS, shareOfVoice } from "@/features/ai-overview/mentions";
import { AI_ENGINES, ENGINE_PRICE_ITEM, clearSearches } from "@/features/ai-overview/read";
import { readAiOverviewState, verifyAccount } from "@/features/ai-overview/store";
import { quote } from "@/features/gbp/prices";
import { readGridState } from "@/features/grid/store";
import { researchKeywords, researchRelated } from "@/features/keywords/store";

import { AccountApiError, failure } from "@/features/account-api/failures";
import { SEARCH_INTENTS } from "@/features/keywords/intent";
import { onlineMarket } from "@/features/keywords/online";
import { cityOf, isOnline, SEARCH_MARKETS, type KeywordRequest, type SearchTerm } from "@/features/keywords/types";
import { addressNeighborhood, commaSeparatedList, MAX_NEIGHBORHOODS } from "@/features/keywords/variations";
import { clearKeywords, DEVICES } from "@/features/organic-rank/read";
import { readRankState, trackAccount } from "@/features/organic-rank/store";
import { runCost as rankCost } from "@/features/organic-rank/track";
import { keywordSchedules } from "@/features/campaigns/store";

import { GRID_LEVELS, top3Percent, type GridLevel } from "@/features/grid/model";
import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { accountProfile, charge, country, fail, idempotencyKey, iso, isoDate, keyOf, pageOffset, profileId, profileOrMain, profileRef, unwrap, upper } from "@/features/account-api/shared";

const listKeywords = defineAction({
  name: "list_keywords",
  description: "The keywords the account already follows for a profile: keywords with rank grids, keywords with organic rank readings, and keywords on a tracking schedule.",
  scope: "read",
  method: "GET",
  path: "/keywords",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: profileRef,
    keywords: z.array(
      z.object({
        keyword: z.string(),
        grid: z.object({ id: z.string(), size: z.number(), level: z.enum(GRID_LEVELS).describe("Reading level: standard and premium read the top 20 per pin, ultra reads the top 100."), nearbyAverage: z.number(), inTop3: z.number(), top3Percent: z.number().describe("Share of the pins where the business is in the top 3, 0 to 100."), readAt: isoDate }).nullable().describe("Latest rank grid of the keyword."),
        organicRank: z.object({ rank: z.number().nullable(), best: z.number().nullable(), country: z.string(), device: z.enum(DEVICES), readAt: isoDate }).nullable().describe("Latest organic rank reading."),
        tracking: z.object({ frequency: z.enum(["weekly", "biweekly", "monthly"]), active: z.boolean(), nextAt: isoDate }).nullable().describe("Grid campaign schedule of the keyword."),
      }),
    ),
  }),
  async run({ accountId }, args) {
    const chosen = await profileOrMain(accountId, args);
    const [grid, rank] = await Promise.all([readGridState(accountId, null, chosen), readRankState(accountId, chosen)]);
    const profile = grid.profile ?? rank.perfil;
    const tracked = profile ? await keywordSchedules(accountId, profile.id) : [];
    type Entry = { keyword: string; grid: { id: string; size: number; level: GridLevel; nearbyAverage: number; inTop3: number; top3Percent: number; readAt: string } | null; organicRank: { rank: number | null; best: number | null; country: string; device: (typeof DEVICES)[number]; readAt: string } | null; tracking: { frequency: "weekly" | "biweekly" | "monthly"; active: boolean; nextAt: string } | null };
    const keywords = new Map<string, Entry>();
    const entry = (keyword: string) => {
      const key = keyword.toLowerCase();
      const found = keywords.get(key) ?? { keyword, grid: null, organicRank: null, tracking: null };
      keywords.set(key, found);
      return found;
    };
    for (const g of [...grid.previous].reverse()) entry(g.keyword).grid = { id: g.id, size: g.size, level: g.level, nearbyAverage: g.nearAverage, inTop3: g.inTop3, top3Percent: top3Percent(g.inTop3, g.total), readAt: iso(g.readAt) };
    for (const r of rank.linhas) entry(r.palavra).organicRank = { rank: r.atual.rank, best: r.best, country: r.pais, device: r.dispositivo, readAt: iso(r.feitaEm) };
    for (const t of tracked) {
      const found = entry(t.keyword);
      if (!found.tracking || (t.active && !found.tracking.active)) found.tracking = { frequency: t.frequency, active: t.active, nextAt: iso(t.nextAt) };
    }
    return { profile: profile ? { id: profile.id, name: profile.name } : null, keywords: [...keywords.values()] };
  },
});

const TERM_ORIGIN = { variacao: "variation", ideia_google: "google_idea", related: "related" } as const;
const TREND_DIRECTION = { sobe: "up", cai: "down", estavel: "stable" } as const;
const AD_COMPETITION = { baixa: "low", media: "medium", alta: "high", sem_dado: "no_data" } as const;

function termView(term: SearchTerm) {
  return {
    text: term.texto,
    origin: TERM_ORIGIN[term.origem],
    localIntent: term.localIntent,
    monthlySearches: term.volume.tipo === "numero" ? term.volume.valor : null,
    trend: term.tendencia.tipo === "serie" ? { months: [...term.tendencia.meses], direction: TREND_DIRECTION[term.tendencia.heading], changePercent: term.tendencia.variationPct, peakMonth: term.tendencia.peakMonth } : null,
    adCompetition: AD_COMPETITION[term.concorrencia],
    cpc: term.cpc,
    intent: term.intent,
    goodForGrid: term.boaParaGrade,
  };
}

const COUNTRY_NEEDED = new AccountApiError(400, "invalid_params", "market online needs country, a two-letter code such as BR or US.");
const COUNTRY_ONLINE_ONLY = new AccountApiError(400, "invalid_params", "country works only with market online. A local research uses the city of the profile.");

async function onlineRequest(accountId: string, args: Record<string, unknown>): Promise<KeywordRequest> {
  if (typeof args.country !== "string") throw COUNTRY_NEEDED;
  const code = upper(args.country);
  if (!onlineMarket(code)) return fail("pais_invalido");
  if (typeof args.profile_id === "string") await accountProfile(accountId, args.profile_id);
  return { product: String(args.service), country: code, synonyms: (args.synonyms as string[]).map(String) };
}

async function localRequest(accountId: string, args: Record<string, unknown>): Promise<KeywordRequest> {
  if (args.country !== undefined) throw COUNTRY_ONLINE_ONLY;
  const profile = await accountProfile(accountId, args.profile_id);
  const city = cityOf(profile.city ?? "");
  if (!city) return fail("sem_cidade");
  const neighborhoods = Array.isArray(args.neighborhoods) ? args.neighborhoods.map(String) : commaSeparatedList(addressNeighborhood(profile.address, city) ?? "", MAX_NEIGHBORHOODS);
  return { service: String(args.service), perfil: { cidade: city, neighborhoods }, synonyms: (args.synonyms as string[]).map(String) };
}

const RELATED_PAGE = 100;
const LEVEL = { pais: "country", cidade: "city" } as const;

async function relatedPage(accountId: string, request: KeywordRequest, offset: number) {
  const result = await researchRelated(accountId, request);
  if (!result.ok && result.code === "balance") throw failure({ ok: false, codigo: "saldo", saldo: result.balance });
  if (!result.ok) return fail(RELATED_FAILURE[result.code]);
  const { research, level, related, charged } = result;
  return { city: research.cidade, service: research.service, creditsCharged: charged, volumeLevel: LEVEL[level], relatedTotal: related.terms.length, terms: related.terms.slice(offset, offset + RELATED_PAGE).map(termView) };
}

const RELATED_FAILURE = { base: "kw_base", provider: "kw_provedor", place: "kw_local" } as const;

const researchKeywordsAction = defineAction({
  name: "research_keywords",
  description: "Research keywords for a service or product: monthly searches, 12-month trend, cost per click and ad competition. market local searches the city of a profile; market online searches a whole country, for an online store, and needs country but no profile. When unsure which one fits, ask the user before the call. Costs the localKeywords price in get_credits. Repeating it the same day is free; a failed or empty one is refunded. Daily limit per account. more finds up to 400 related keywords and is expensive (moreKeywords price): offer it with the price, and use it only when the user agrees.",
  scope: "run",
  method: "POST",
  path: "/keywords/research",
  input: z.object({
    service: z.string().min(1).max(80).describe("What the business sells, for example dog grooming or running shoes."),
    market: z.enum(SEARCH_MARKETS).default("local"),
    country: country.optional().describe("Two-letter code, for example BR. Only with market online, and required there."),
    synonyms: z.array(z.string().min(1).max(80)).max(20).default([]).describe("Other names customers use for it."),
    neighborhoods: z.array(z.string().min(1).max(80)).max(MAX_NEIGHBORHOODS).optional().describe("Only with market local. Omit to use the one in the profile's address."),
    more: z.boolean().default(false).describe("After the same research ran without it. Fewer than 20 new keywords are refunded."),
    offset: pageOffset.describe("Only with more: terms to skip, 100 per answer. Later pages are free."),
    profile_id: profileId,
  }),
  output: z.object({
    market: z.enum(SEARCH_MARKETS),
    city: z.string().nullable().describe("null with market online."),
    country: z.string().nullable().describe("null with market local."),
    service: z.string(),
    creditsCharged: z.number().describe("Credits taken by this call. 0 when the same research already ran today."),
    volumeLevel: z.enum(["country", "city"]).describe("Whether the volumes are for the whole country or for the city."),
    relatedTotal: z.number().nullable().describe("Keywords found by more, of which terms has one page. null without more."),
    terms: z.array(
      z.object({
        text: z.string(),
        origin: z.enum(["variation", "google_idea", "related"]),
        localIntent: z.boolean(),
        monthlySearches: z.number().nullable().describe("null when the term has too few searches to measure."),
        trend: z
          .object({ months: z.array(z.number()).describe("Searches of the last 12 months, oldest first."), direction: z.enum(["up", "down", "stable"]), changePercent: z.number().nullable(), peakMonth: z.number().describe("Month of the year with the most searches, 1 to 12.") })
          .nullable(),
        adCompetition: z.enum(["low", "medium", "high", "no_data"]),
        cpc: z.number().nullable().describe("Average cost per click in US dollars."),
        intent: z.enum(SEARCH_INTENTS).describe("What the words say about the searcher; broad when they give no clue."),
        goodForGrid: z.boolean().describe("true when the term suits a rank grid."),
      }),
    ),
  }),
  async run({ accountId }, args) {
    const request = args.market === "online" ? await onlineRequest(accountId, args) : await localRequest(accountId, args);
    const about = { market: isOnline(request) ? ("online" as const) : ("local" as const), country: isOnline(request) ? request.country : null };
    if (args.more) return { ...about, ...(await relatedPage(accountId, request, Number(args.offset))) };
    const result = await researchKeywords(accountId, request);
    if (result.tipo === "falha" && result.motivo === "saldo") throw failure({ ok: false, codigo: "saldo", saldo: result.balance });
    if (result.tipo === "falha") return fail(`kw_${result.motivo}`);
    if (result.tipo === "vazio") return fail("invalido");
    return {
      ...about,
      city: result.research.cidade,
      service: result.research.service,
      creditsCharged: result.charged,
      volumeLevel: LEVEL[result.nivel],
      relatedTotal: null,
      terms: result.research.termos.map(termView),
    };
  },
});

const getRankings = defineAction({
  name: "get_rankings",
  description: "Organic Google rank of a profile's website for each keyword read so far, with the page that ranks, the best rank seen, the history and the sites ahead.",
  scope: "read",
  method: "GET",
  path: "/rankings",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: profileRef,
    domain: z.string().nullable().describe("Domain of the profile's website."),
    configured: z.boolean().describe("false when this server cannot run new rank reads."),
    creditsPerKeyword: z.number(),
    latest: z.object({ keywords: z.array(z.string()), country: z.string().nullable(), device: z.enum(DEVICES).nullable() }).describe("Input of the latest run."),
    rows: z.array(
      z.object({
        keyword: z.string(),
        country: z.string(),
        device: z.enum(DEVICES),
        readAt: isoDate,
        rank: z.number().nullable().describe("null when the website is outside the results read."),
        previousRank: z.number().nullable(),
        bestRank: z.number().nullable(),
        url: z.string().nullable().describe("Page of the website that ranks."),
        title: z.string().nullable(),
        ahead: z.array(z.object({ domain: z.string(), rank: z.number() })).describe("Sites that rank above the website."),
        history: z.array(z.object({ readAt: isoDate, rank: z.number().nullable() })),
      }),
    ),
    runs: z.array(z.object({ readAt: isoDate, country: z.string(), device: z.enum(DEVICES), keywords: z.number(), found: z.number() })),
  }),
  async run({ accountId }, args) {
    const state = await readRankState(accountId, await profileOrMain(accountId, args));
    return {
      profile: state.perfil ? { id: state.perfil.id, name: state.perfil.name } : null,
      domain: state.dominio,
      configured: state.configured,
      creditsPerKeyword: quote("posicaoOrganica"),
      latest: { keywords: state.ultimas.palavras, country: state.ultimas.pais, device: state.ultimas.dispositivo },
      rows: state.linhas.map((r) => ({
        keyword: r.palavra,
        country: r.pais,
        device: r.dispositivo,
        readAt: iso(r.feitaEm),
        rank: r.atual.rank,
        previousRank: r.anterior ?? null,
        bestRank: r.best,
        url: r.atual.url,
        title: r.atual.title,
        ahead: r.atual.ahead.map((a) => ({ domain: a.domain, rank: a.rank })),
        history: r.history.map((p) => ({ readAt: iso(p.feitaEm), rank: p.posicao })),
      })),
      runs: state.runs.map((r) => ({ readAt: iso(r.feitaEm), country: r.pais, device: r.dispositivo, keywords: r.readItems, found: r.achadas })),
    };
  },
});

const runRankings = defineAction({
  name: "run_rankings",
  description: `Read the organic Google rank of a profile's website for up to 10 keywords. Costs ${priceOf("posicaoOrganica")} per keyword; keywords that fail are returned. ${PRICE_NOTE} Read the result with get_rankings.`,
  scope: "run",
  method: "POST",
  path: "/rankings",
  idempotency: "native",
  input: z.object({
    keywords: z.array(z.string().min(1).max(120)).min(1).max(10),
    country,
    device: z.enum(DEVICES).default("desktop"),
    profile_id: profileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ read: z.number().describe("Keywords read."), failed: z.number().describe("Keywords that failed and were not charged."), found: z.number().describe("Keywords where the website ranks."), ...charge }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const keywords = args.keywords as string[];
    const done = unwrap(
      await trackAccount(accountId, { perfilId: profile.id, palavras: keywords, pais: upper(args.country), dispositivo: args.device, chave: keyOf(args), confirmedCost: rankCost(clearKeywords(keywords).length) }),
    );
    return { read: done.feitas, failed: done.falharam, found: done.achadas, creditsCharged: done.charged, repeated: done.repetida };
  },
});

const getAiOverview = defineAction({
  name: "get_ai_overview",
  description: "AI answer checks of a profile: for each search and engine, whether an AI answer showed up, whether the business was cited, and whether its website was a source.",
  scope: "read",
  method: "GET",
  path: "/ai-overview",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: profileRef,
    configured: z.boolean().describe("false when this server cannot run new checks."),
    creditsPerCheck: z.number().describe("Price of one search on Google's AI answer, AI Mode, ChatGPT or Gemini."),
    creditsPerEngine: z.record(z.string(), z.number()).describe("Price of one search on each engine, with any running discount."),
    latest: z.object({ searches: z.array(z.string()), engines: z.array(z.string()), country: z.string().nullable() }).describe("Input of the latest run."),
    rows: z.array(
      z.object({
        search: z.string(),
        engine: z.enum(AI_ENGINES),
        readAt: isoDate,
        hasAnswer: z.boolean(),
        text: z.string().describe("The AI answer, empty when there was none."),
        cited: z.boolean().describe("true when the answer names the business."),
        siteIsSource: z.boolean().describe("true when the answer links to the profile's website."),
        sources: z.array(z.object({ domain: z.string(), url: z.string().nullable(), title: z.string().nullable() })),
        others: z.array(z.string()).describe("Other businesses the answer names."),
        position: z.number().nullable().describe("Position of the business among the businesses the answer names; null when not named or read before positions were kept."),
        sentiment: z.enum(SENTIMENTS).nullable().describe("Tone of the sentence that names the business, read with a word list."),
        mentions: z.array(z.string()).describe("Businesses the answer names, matched against the profile's competitors and Maps results, in order."),
      }),
    ),
    shareOfVoice: z.array(z.object({ name: z.string(), answers: z.number(), percent: z.number(), you: z.boolean() })).describe("Businesses named across these answers, ranked by share, the profile included."),
    runs: z.array(z.object({ readAt: isoDate, checked: z.number(), cited: z.number() })),
  }),
  async run({ accountId }, args) {
    const state = await readAiOverviewState(accountId, await profileOrMain(accountId, args));
    return {
      profile: state.profile ? { id: state.profile.id, name: state.profile.name } : null,
      configured: state.configured,
      creditsPerCheck: quote("visaoIaBusca"),
      creditsPerEngine: Object.fromEntries(AI_ENGINES.map((engine) => [engine, quote(ENGINE_PRICE_ITEM[engine])])),
      latest: { searches: state.ultimas.buscas, engines: state.ultimas.motores, country: state.ultimas.country },
      rows: state.linhas.map((r) => ({
        search: r.busca,
        engine: r.motor,
        readAt: iso(r.feitaEm),
        hasAnswer: r.leitura?.hasAnswer ?? false,
        text: r.leitura?.text ?? "",
        cited: r.leitura?.cited ?? false,
        siteIsSource: r.leitura?.siteIsSource ?? false,
        sources: (r.leitura?.sources ?? []).map((s) => ({ domain: s.domain, url: s.url, title: s.title })),
        others: r.leitura?.others ?? [],
        position: r.leitura?.position ?? null,
        sentiment: r.leitura?.sentiment ?? null,
        mentions: r.leitura?.mentions ?? [],
      })),
      shareOfVoice: state.profile ? shareOfVoice(state.linhas.flatMap((r) => (r.leitura?.hasAnswer && r.leitura.mentions ? [{ cited: r.leitura.cited, mentions: r.leitura.mentions }] : [])), state.profile.name) : [],
      runs: state.runs.map((r) => ({ readAt: iso(r.feitaEm), checked: r.verificadas, cited: r.citado })),
    };
  },
});

const runAiOverview = defineAction({
  name: "run_ai_overview",
  description: `Check whether AI answers cite a profile for up to 5 searches on the chosen engines. Costs ${priceOf("visaoIaBusca")} per search on Google's AI answer, AI Mode, ChatGPT and Gemini; Claude takes ${priceOf("aiAnswerClaude")} and Perplexity ${priceOf("aiAnswerPerplexity")} per search. Checks that fail are returned. ${PRICE_NOTE} Read the result with get_ai_overview.`,
  scope: "run",
  method: "POST",
  path: "/ai-overview",
  idempotency: "native",
  input: z.object({
    searches: z.array(z.string().min(1).max(120)).min(1).max(5),
    engines: z.array(z.enum(AI_ENGINES)).min(1).max(AI_ENGINES.length).default(["google"]),
    country,
    profile_id: profileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ checked: z.number(), failed: z.number().describe("Checks that failed and were not charged."), cited: z.number().describe("Checks where the business was cited."), ...charge }),
  async run({ accountId }, args) {
    const searches = args.searches as string[];
    const engines = [...new Set(args.engines as string[])];
    const done = unwrap(
      await verifyAccount(accountId, { buscas: searches, motores: engines, pais: upper(args.country), chave: keyOf(args), confirmedCost: aiOverviewCost(clearSearches(searches).length, clearEngines(engines)) }, await profileOrMain(accountId, args)),
    );
    return { checked: done.feitas, failed: done.falharam, cited: done.citado, creditsCharged: done.charged, repeated: done.repetida };
  },
});

export const SEARCH_ACTIONS: AccountAction[] = [listKeywords, researchKeywordsAction, getRankings, runRankings, getAiOverview, runAiOverview];
