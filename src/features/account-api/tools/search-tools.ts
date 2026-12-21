import "server-only";

import { z } from "zod";

import { clearEngines, runCost as aiOverviewCost } from "@/features/ai-overview/check";
import { SENTIMENTS, shareOfVoice } from "@/features/ai-overview/mentions";
import { AI_ENGINES, ENGINE_PRICE_ITEM, clearSearches } from "@/features/ai-overview/read";
import { readAiOverviewState, verifyAccount } from "@/features/ai-overview/store";
import type { GapReading } from "@/features/competitors/gap";
import { readGapState, searchAccountGap } from "@/features/competitors/gap-store";
import { readCompetitorsState } from "@/features/competitors/store";
import { analysisCost } from "@/features/domain/analyze";
import type { BacklinksReading, OverviewReading } from "@/features/domain/read";
import { analyzeAccountDomain, readDomainState } from "@/features/domain/store";
import { listPrice, quote } from "@/features/gbp/prices";
import { readGridState } from "@/features/grid/store";
import { researchKeywords } from "@/features/keywords/store";

import { failure } from "@/features/account-api/failures";
import { cityOf, type SearchTerm } from "@/features/keywords/types";
import { addressNeighborhood, commaSeparatedList, MAX_NEIGHBORHOODS } from "@/features/keywords/variations";
import { clearKeywords, DEVICES } from "@/features/organic-rank/read";
import { readRankState, trackAccount } from "@/features/organic-rank/store";
import { runCost as rankCost } from "@/features/organic-rank/track";
import { keywordSchedules } from "@/features/campaigns/store";

import { GRID_LEVELS, top3Percent, type GridLevel } from "@/features/grid/model";
import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { accountProfile, fail, idempotencyKey, isoDate, keyOf, profileId, profileIdOf, profileRef, unwrap } from "@/features/account-api/shared";

const country = z.string().regex(/^[A-Za-z]{2}$/).describe("Two-letter country code, for example BR or US.");
const upper = (value: unknown) => String(value).toUpperCase();
const iso = (date: Date) => date.toISOString();

const charge = { creditsCharged: z.number().describe("Credits taken by this call. 0 when the idempotency_key was already used."), repeated: z.boolean().describe("true when this idempotency_key was used before and nothing was charged.") };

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
    const chosen = await profileIdOf(accountId, args);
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

const TERM_ORIGIN = { variacao: "variation", ideia_google: "google_idea" } as const;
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
    goodForGrid: term.boaParaGrade,
  };
}

const researchKeywordsAction = defineAction({
  name: "research_keywords",
  description: "Research local keywords for a service in a profile's city: monthly search volume, 12-month trend and ad competition for each variation. Costs the localKeywords price in get_credits. The same research on the same day is not charged again, and a research that fails or finds nothing is refunded. There is also a daily limit per account.",
  scope: "run",
  method: "POST",
  path: "/keywords/research",
  input: z.object({
    service: z.string().min(1).max(80).describe("What the business sells, for example dog grooming."),
    synonyms: z.array(z.string().min(1).max(80)).max(20).default([]).describe("Other names customers use for the service."),
    neighborhoods: z.array(z.string().min(1).max(80)).max(MAX_NEIGHBORHOODS).optional().describe("Neighborhoods to combine with the service. Omit to use the one in the profile's address."),
    profile_id: profileId,
  }),
  output: z.object({
    city: z.string(),
    service: z.string(),
    creditsCharged: z.number().describe("Credits taken by this call. 0 when the same research already ran today."),
    volumeLevel: z.enum(["country", "city"]).describe("Whether the volumes are for the whole country or for the city."),
    terms: z.array(
      z.object({
        text: z.string(),
        origin: z.enum(["variation", "google_idea"]),
        localIntent: z.boolean(),
        monthlySearches: z.number().nullable().describe("null when the term has too few searches to measure."),
        trend: z
          .object({ months: z.array(z.number()).describe("Searches of the last 12 months, oldest first."), direction: z.enum(["up", "down", "stable"]), changePercent: z.number().nullable(), peakMonth: z.number().describe("Month of the year with the most searches, 1 to 12.") })
          .nullable(),
        adCompetition: z.enum(["low", "medium", "high", "no_data"]),
        goodForGrid: z.boolean().describe("true when the term suits a rank grid."),
      }),
    ),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const city = cityOf(profile.city ?? "");
    if (!city) return fail("sem_cidade");
    const neighborhoods = Array.isArray(args.neighborhoods) ? args.neighborhoods.map(String) : commaSeparatedList(addressNeighborhood(profile.address, city) ?? "", MAX_NEIGHBORHOODS);
    const result = await researchKeywords(accountId, { service: String(args.service), perfil: { cidade: city, neighborhoods }, synonyms: (args.synonyms as string[]).map(String) });
    if (result.tipo === "falha" && result.motivo === "saldo") throw failure({ ok: false, codigo: "saldo", saldo: result.balance });
    if (result.tipo === "falha") return fail(`kw_${result.motivo}`);
    if (result.tipo === "vazio") return fail("invalido");
    return { city: result.research.cidade, service: result.research.service, creditsCharged: result.charged, volumeLevel: result.nivel === "pais" ? ("country" as const) : ("city" as const), terms: result.research.termos.map(termView) };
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
    const state = await readRankState(accountId, await profileIdOf(accountId, args));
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
      await trackAccount(accountId, { perfilId: profile.id, palavras: keywords, pais: upper(args.country), dispositivo: args.device, chave: keyOf(args), confirmedCost: rankCost(clearKeywords(keywords).length) }, profile.id),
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
    const state = await readAiOverviewState(accountId, await profileIdOf(accountId, args));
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
      await verifyAccount(accountId, { buscas: searches, motores: engines, pais: upper(args.country), chave: keyOf(args), confirmedCost: aiOverviewCost(clearSearches(searches).length, clearEngines(engines)) }, await profileIdOf(accountId, args)),
    );
    return { checked: done.feitas, failed: done.falharam, cited: done.citado, creditsCharged: done.charged, repeated: done.repetida };
  },
});

const overview = z
  .object({
    organic: z.object({
      traffic: z.number().describe("Estimated organic visits per month."),
      keywords: z.number(),
      top3: z.number(),
      top10: z.number(),
      usdValue: z.number().describe("What the organic traffic would cost in ads, in US dollars per month."),
      newKeywords: z.number(),
      lostKeywords: z.number(),
      paidKeywords: z.number(),
    }),
    pages: z.array(z.object({ url: z.string(), traffic: z.number(), keywords: z.number(), top3: z.number() })),
  })
  .nullable()
  .describe("null when this part could not be read.");

const backlinks = z
  .object({
    authority: z.number().describe("0 to 100."),
    backlinks: z.number(),
    domains: z.number().describe("Referring domains."),
    nofollowDomains: z.number(),
    broken: z.number(),
    spam: z.number().nullable(),
    since: z.string().nullable(),
    items: z.array(z.object({ domain: z.string(), url: z.string(), target: z.string(), anchor: z.string(), dofollow: z.boolean(), strength: z.number().nullable(), firstSeen: z.string().nullable(), spam: z.number().nullable() })),
  })
  .nullable()
  .describe("null when this part could not be read.");

function overviewView(o: OverviewReading | null) {
  if (!o) return null;
  const organic = o.organic;
  return {
    organic: { traffic: organic.traffic, keywords: organic.keywords, top3: organic.top3, top10: organic.top10, usdValue: organic.usdValue, newKeywords: organic.newKeywords, lostKeywords: organic.lostKeywords, paidKeywords: organic.paidKeywords },
    pages: o.pages.map((p) => ({ url: p.url, traffic: p.traffic, keywords: p.keywords, top3: p.top3 })),
  };
}

function backlinksView(b: BacklinksReading | null) {
  if (!b) return null;
  return {
    authority: b.authority,
    backlinks: b.backlinks,
    domains: b.domains,
    nofollowDomains: b.nofollowDomains,
    broken: b.broken,
    spam: b.spam,
    since: b.since,
    items: b.items.map((i) => ({ domain: i.domain, url: i.url, target: i.target, anchor: i.anchor, dofollow: i.dofollow, strength: i.strength, firstSeen: i.firstSeen, spam: i.spam })),
  };
}

const getDomain = defineAction({
  name: "get_domain",
  description: "The latest domain analysis: organic traffic and keywords, top pages, authority and backlinks, plus the history and the domains analysed recently. Omit domain for the latest one.",
  scope: "read",
  method: "GET",
  path: "/domain",
  input: z.object({ domain: z.string().min(1).max(200).optional().describe("A domain analysed before, for example example.com."), profile_id: profileId }),
  output: z.object({
    profileDomain: z.string().nullable(),
    profileCountry: z.string().nullable(),
    configured: z.boolean().describe("false when this server cannot run new analyses."),
    credits: z.number().describe("What run_domain_analysis costs when both parts are read."),
    current: z.object({ domain: z.string(), country: z.string(), readAt: isoDate, overview, backlinks, backlinksUnavailable: z.boolean().describe("true when this server cannot read backlinks.") }).nullable(),
    history: z.array(z.object({ readAt: isoDate, traffic: z.number().nullable(), keywords: z.number().nullable(), authority: z.number().nullable(), referringDomains: z.number().nullable() })),
    recent: z.array(z.object({ domain: z.string(), readAt: isoDate })),
  }),
  async run({ accountId }, args) {
    const state = await readDomainState(accountId, typeof args.domain === "string" ? args.domain : null, await profileIdOf(accountId, args));
    const current = state.atual;
    return {
      profileDomain: state.profileDomain,
      profileCountry: state.profileCountry,
      configured: state.configured,
      credits: analysisCost(),
      current: current ? { domain: current.dominio, country: current.pais, readAt: iso(current.feitaEm), overview: overviewView(current.visao), backlinks: backlinksView(current.backlinks), backlinksUnavailable: current.withoutSignature } : null,
      history: state.history.map((h) => ({ readAt: iso(h.feitaEm), traffic: h.trafego, keywords: h.palavras, authority: h.autoridade, referringDomains: h.dominios })),
      recent: state.recentes.map((r) => ({ domain: r.dominio, readAt: iso(r.feitaEm) })),
    };
  },
});

const runDomainAnalysis = defineAction({
  name: "run_domain_analysis",
  description: `Analyse any domain: organic overview (${priceOf("dominioVisao")}) and backlinks (${priceOf("dominioBacklinks")}). ${PRICE_NOTE} A part that cannot be read is not charged: overviewRead and backlinksRead say which parts were read. The analysis is stored under the profile; read it with get_domain.`,
  scope: "run",
  method: "POST",
  path: "/domain",
  idempotency: "native",
  input: z.object({ domain: z.string().min(1).max(200).describe("Domain or address, for example example.com."), country, profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({
    domain: z.string(),
    overviewRead: z.boolean().describe("true when the organic overview was read and charged."),
    backlinksRead: z.boolean().describe("true when the backlinks were read and charged."),
    backlinksUnavailable: z.boolean().describe("true when this server cannot read backlinks."),
    ...charge,
  }),
  async run({ accountId }, args) {
    const done = unwrap(await analyzeAccountDomain(accountId, { dominio: args.domain, pais: upper(args.country), chave: keyOf(args) }, await profileIdOf(accountId, args)));
    return { domain: done.dominio, overviewRead: done.visao, backlinksRead: done.backlinks, backlinksUnavailable: done.withoutSignature, creditsCharged: done.charged, repeated: done.repetida };
  },
});

const gapRead = {
  yourDomain: z.string(),
  competitorDomain: z.string(),
  competitorName: z.string(),
  country: z.string(),
  total: z.number().describe("Keywords the competitor ranks for and the profile's website does not."),
  keywords: z.array(z.object({ keyword: z.string(), volume: z.number().nullable(), cpc: z.number().nullable(), difficulty: z.number().nullable(), rank: z.number().nullable().describe("Rank of the competitor."), url: z.string().nullable() })),
};

function gapView(reading: GapReading) {
  return {
    yourDomain: reading.yourDomain,
    competitorDomain: reading.competitorDomain,
    competitorName: reading.competitorName,
    country: reading.country,
    total: reading.total,
    keywords: reading.keywords.map((k) => ({ keyword: k.keyword, volume: k.volume, cpc: k.cpc, difficulty: k.difficulty, rank: k.rank, url: k.url })),
  };
}

const getKeywordGap = defineAction({
  name: "get_keyword_gap",
  description: "The latest keyword gap of a profile: keywords a competitor's website ranks for and the profile's website does not. Also lists the competitors that can be compared, taken from the latest competitor read.",
  scope: "read",
  method: "GET",
  path: "/keyword-gap",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    available: z.boolean().describe("false when this server cannot run a keyword gap."),
    credits: z.number().describe("What run_keyword_gap costs."),
    yourDomain: z.string().nullable(),
    competitors: z.array(z.object({ placeId: z.string().describe("Pass it to run_keyword_gap as competitor_place_id."), name: z.string(), rank: z.number(), domain: z.string() })),
    latest: z.object({ readAt: isoDate, ...gapRead }).nullable(),
  }),
  async run({ accountId }, args) {
    const competitors = await readCompetitorsState(accountId, await profileIdOf(accountId, args));
    if (!competitors.alvo) return fail("sem_perfil");
    const state = await readGapState(accountId, competitors.alvo.id, competitors.alvo.site, competitors.ultima?.leitura ?? null);
    return {
      available: state.available,
      credits: state.preco,
      yourDomain: state.dominioVoce,
      competitors: state.options.map((c) => ({ placeId: c.placeId, name: c.nome, rank: c.posicao, domain: c.dominio })),
      latest: state.ultima ? { readAt: iso(state.ultima.lidaEm), ...gapView(state.ultima.leitura) } : null,
    };
  },
});

const runKeywordGap = defineAction({
  name: "run_keyword_gap",
  description: `Compare a profile's website with one competitor's website and list the keywords the competitor ranks for. Costs ${priceOf("lacunaPalavras")}. ${PRICE_NOTE} Run run_competitors first; get_keyword_gap lists the competitors.`,
  scope: "run",
  method: "POST",
  path: "/keyword-gap",
  idempotency: "native",
  input: z.object({ competitor_place_id: z.string().min(1).max(200).describe("placeId of a competitor from get_keyword_gap."), profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ ...charge, ...gapRead }),
  async run({ accountId }, args) {
    const done = unwrap(await searchAccountGap(accountId, String(args.competitor_place_id), keyOf(args), await profileIdOf(accountId, args)));
    return { creditsCharged: done.charged, repeated: done.repetida, ...gapView(done.leitura) };
  },
});

export const SEARCH_ACTIONS: AccountAction[] = [listKeywords, researchKeywordsAction, getRankings, runRankings, getAiOverview, runAiOverview, getDomain, runDomainAnalysis, getKeywordGap, runKeywordGap];
