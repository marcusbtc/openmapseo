import "server-only";

import { z } from "zod";

import type { GapReading } from "@/features/competitors/gap";
import { readGapState, searchAccountGap } from "@/features/competitors/gap-store";
import { readCompetitorsState } from "@/features/competitors/store";
import { analysisCost } from "@/features/domain/analyze";
import type { BacklinksReading, OverviewReading } from "@/features/domain/read";
import { analyzeAccountDomain, readDomainState } from "@/features/domain/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { charge, country, fail, idempotencyKey, iso, isoDate, keyOf, profileId, profileIdOf, profileOrMain, unwrap, upper } from "@/features/account-api/shared";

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
    const competitors = await readCompetitorsState(accountId, await profileOrMain(accountId, args));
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
    const done = unwrap(await searchAccountGap(accountId, String(args.competitor_place_id), keyOf(args), await profileOrMain(accountId, args)));
    return { creditsCharged: done.charged, repeated: done.repetida, ...gapView(done.leitura) };
  },
});

export const DOMAIN_ACTIONS: AccountAction[] = [getDomain, runDomainAnalysis, getKeywordGap, runKeywordGap];
