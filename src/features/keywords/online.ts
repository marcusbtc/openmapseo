import { countryLanguage, countryLocation } from "@/features/pre-analysis/countries";

import { ENDPOINT_VOLUME, IDEAS_ENDPOINT, acceptedKeywords, taskResult, type Call } from "./dataforseo";
import { readGoogleAdsResult } from "./google-ads";
import { mergeFolded, sort, termFields, volumeLookups, volumesByFold, type Candidate } from "./search";
import { containsPhrase, foldKey, spaces, type KeywordResearch, type OnlineRequest } from "./types";

export const MAX_ONLINE_IDEAS = 60;
export const MAX_SEEDS = 20;
const MIN_SHARED_LETTERS = 3;
const CONNECTING_WORDS = new Set(["com", "para", "por", "sem", "dos", "das", "uma", "con", "del", "las", "los", "sin", "una", "and", "for", "the", "with"]);

const ENGLISH_SPEAKING = new Set(["AU", "BB", "BS", "BZ", "CA", "GB", "GH", "GY", "IE", "IN", "JM", "KE", "MT", "NG", "NZ", "PH", "SG", "TT", "UG", "US", "ZA", "ZM", "ZW"]);

export type OnlineLanguage = "pt" | "es" | "en";

type Modifiers = { readonly before: readonly string[]; readonly after: readonly string[]; readonly synonymAfter: string };

const MODIFIERS: Record<OnlineLanguage, Modifiers> = {
  pt: { before: ["comprar", "melhor"], after: ["preço", "barato", "online", "promoção", "frete grátis"], synonymAfter: "preço" },
  es: { before: ["comprar", "mejor"], after: ["precio", "barato", "online", "oferta", "envío gratis"], synonymAfter: "precio" },
  en: { before: ["buy", "best", "cheap"], after: ["price", "online", "sale", "free shipping"], synonymAfter: "price" },
};

const NEARBY = ["perto de mim", "near me", "cerca de mi"] as const;

export type OnlineMarket = { readonly location: number; readonly language: OnlineLanguage | null };

export function onlineMarket(country: string): OnlineMarket | null {
  const location = countryLocation(country);
  if (location === null) return null;
  const language = countryLanguage(country);
  if (language === "pt" || language === "es") return { location, language };
  return { location, language: ENGLISH_SPEAKING.has(country) ? "en" : null };
}

export type CountrySource = {
  ideas(seeds: readonly string[]): unknown | Promise<unknown>;
  volume(keywords: readonly string[]): unknown | Promise<unknown>;
};

export function countrySource(call: Call, market: OnlineMarket): CountrySource {
  const place = { location_code: market.location, ...(market.language ? { language_code: market.language } : {}) };
  async function ask(endpoint: string, keywords: readonly string[], extra: Record<string, unknown> = {}) {
    const accepted = acceptedKeywords(keywords);
    return accepted.length ? taskResult(await call(endpoint, [{ keywords: accepted, ...place, ...extra }])) : [];
  }
  return {
    ideas: (seeds) => ask(IDEAS_ENDPOINT, seeds.slice(0, MAX_SEEDS), { sort_by: "search_volume" }),
    volume: (keywords) => ask(ENDPOINT_VOLUME, keywords),
  };
}

export function onlinePhrases(product: string, synonyms: readonly string[], language: OnlineLanguage | null): string[] {
  const phrases = [product];
  if (language) {
    const { before, after, synonymAfter } = MODIFIERS[language];
    const missing = (word: string) => !containsPhrase(foldKey(product), foldKey(word));
    phrases.push(...before.filter(missing).map((word) => `${word} ${product}`), ...after.filter(missing).map((word) => `${product} ${word}`));
    return [...phrases, ...synonyms.flatMap((synonym) => [synonym, `${synonym} ${synonymAfter}`])];
  }
  return [...phrases, ...synonyms];
}

function words(text: string): string[] {
  return foldKey(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= MIN_SHARED_LETTERS && !CONNECTING_WORDS.has(word))
    .map((word) => word.replace(/s$/, ""));
}

export function sharesWord(names: readonly string[]): (keyword: string) => boolean {
  const known = new Set(names.flatMap(words));
  return (keyword) => words(keyword).some((word) => known.has(word));
}

export function mentionsNearby(text: string): boolean {
  return NEARBY.some((phrase) => containsPhrase(foldKey(text), phrase));
}

export function closestIdeas<T extends { readonly keyword: string }>(ideas: readonly T[], seeds: readonly string[]): T[] {
  const shared = sharesWord(seeds);
  const shares = (idea: T) => shared(idea.keyword);
  return [...ideas.filter(shares), ...ideas.filter((idea) => !shares(idea))].slice(0, MAX_ONLINE_IDEAS);
}

export async function runOnlineResearch(request: OnlineRequest, language: OnlineLanguage | null, source: CountrySource): Promise<KeywordResearch> {
  const product = spaces(request.product);
  if (acceptedKeywords([product]).length === 0) return { ok: false, reason: "servico_vazio" };
  const synonyms = request.synonyms.map(spaces).filter(Boolean);
  const seeds = [product, ...synonyms];
  const phrases = onlinePhrases(product, synonyms, language);
  const ideas = closestIdeas(readGoogleAdsResult(await source.ideas(seeds)), seeds);
  const candidates = mergeFolded([
    ...phrases.map((text): Candidate => ({ texto: text, origem: "variacao", localIntent: mentionsNearby(text) })),
    ...ideas.map((idea): Candidate => ({ texto: spaces(idea.keyword), origem: "ideia_google", localIntent: mentionsNearby(idea.keyword) })),
  ]);
  const lookups = volumeLookups([...phrases, ...ideas.map((idea) => idea.keyword)]);
  const volumes = volumesByFold(readGoogleAdsResult(await source.volume(lookups)));
  return { ok: true, service: product, cidade: null, termos: sort(candidates.map((candidate) => ({ ...candidate, ...termFields(candidate.texto, volumes), boaParaGrade: false }))) };
}
