import "server-only";

import { createHash } from "node:crypto";

import { callDataForSeo, type DataForSeoAccess } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/features/gbp/money";
import { quote } from "@/features/gbp/prices";
import { refundCharge, spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";

import { ENDPOINT_VOLUME, SourceFailure, acceptedKeywords, dataForSeoSource, type Call, type LocalAds } from "./dataforseo";
import { readGoogleAdsResult } from "./google-ads";
import { countrySource, onlineMarket, runOnlineResearch, type OnlineMarket } from "./online";
import { findRelated, RELATED_MIN } from "./related";
import { runResearch } from "./search";
import { foldKey, termKey, type City, type KeywordRequest, type KeywordResearch, isOnline, type RelatedKeywords, type ResearchReady } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 200;
const DEFAULT_DAILY_LIMIT = 30;
const PRICE_ITEM = "palavrasLocal" as const;
const MORE_ITEM = "moreKeywords" as const;
export const VOLUME_ITEM = "palavrasVolume" as const;
export const VOLUME_READ_MAX = 500;

export type KeywordsResult =
  | { readonly tipo: "real"; readonly research: ResearchReady; readonly nivel: LocalAds["nivel"]; readonly charged: number; readonly related: RelatedKeywords | null }
  | { readonly tipo: "falha"; readonly motivo: "limite" | "provedor" | "local" }
  | { readonly tipo: "falha"; readonly motivo: "saldo"; readonly balance: number }
  | { readonly tipo: "vazio" };

type Stored = { readonly em: number; readonly research: ResearchReady; readonly nivel: LocalAds["nivel"]; readonly related: RelatedKeywords | null };

const CACHE = new Map<string, Stored>();
const LOCATIONS = new Map<string, readonly unknown[]>();

function configuration() {
  const limit = Number.parseInt(process.env.DATAFORSEO_KEYWORDS_DAILY_LIMIT?.trim() ?? "", 10);
  return {
    pais: (process.env.DATAFORSEO_KEYWORDS_COUNTRY?.trim() || "BR").toUpperCase(),
    idioma: (process.env.DATAFORSEO_KEYWORDS_LANGUAGE?.trim() || "pt").toLowerCase(),
    dailyLimit: Number.isFinite(limit) && limit >= 0 ? limit : DEFAULT_DAILY_LIMIT,
  };
}

function cacheKey(request: KeywordRequest, country: string, language: string): string {
  const list = (items: readonly string[]) => items.map(termKey).filter(Boolean).sort();
  if (isOnline(request)) return JSON.stringify(["online", request.country, termKey(request.product), list(request.synonyms)]);
  return JSON.stringify([country, language, termKey(request.service), termKey(request.perfil.cidade), list(request.perfil.neighborhoods), list(request.synonyms)]);
}

function keep(key: string, value: Stored) {
  CACHE.delete(key);
  CACHE.set(key, value);
  while (CACHE.size > MAX_CACHE) {
    const old = CACHE.keys().next().value;
    if (old === undefined) break;
    CACHE.delete(old);
  }
}

function callFrom(accountId: string, access: DataForSeoAccess): Call {
  return async (endpoint, body) => {
    const r = await callDataForSeo(
      { endpoint, body, quotedCostMicroUsd: microUsd(0), metodo: body === undefined ? "GET" : "POST" },
      { fetch, access },
    );
    if (body !== undefined) {
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint,
          costMicroUsd: r.registro.costMicroUsd,
          httpStatus: r.registro.statusHttp,
          taskId: r.registro.taskId,
          error: r.registro.error,
        },
      });
    }
    return { ok: r.registro.ok, corpo: r.body, erro: r.registro.error };
  };
}

function citySource(call: Call, onLevel: (level: LocalAds["nivel"]) => void) {
  const { pais, idioma } = configuration();
  return dataForSeoSource({ chamar: call, pais, idioma, locationsCache: LOCATIONS, onResolveLocation: (local) => onLevel(local.nivel) });
}

function refund(accountId: string, credits: number, reference: string, item: typeof PRICE_ITEM | typeof MORE_ITEM | typeof VOLUME_ITEM = PRICE_ITEM): Promise<void> {
  return refundCharge(accountId, item, credits, `reembolso:${reference}`);
}

function fresh(key: string): Stored | null {
  const stored = CACHE.get(key);
  return stored && Date.now() - stored.em < DAY_MS ? stored : null;
}

function alreadyRead({ research, nivel, related }: Stored): KeywordsResult {
  return { tipo: "real", research, nivel, related, charged: 0 };
}

function chargeReference(kind: string, key: string): string {
  return `${kind}:${createHash("sha256").update(key).digest("hex").slice(0, 24)}:${new Date().toISOString().slice(0, 10)}`;
}

export function storedResearch(request: KeywordRequest): KeywordsResult | null {
  const cfg = configuration();
  const stored = fresh(cacheKey(request, cfg.pais, cfg.idioma));
  return stored ? alreadyRead(stored) : null;
}

export function keywordResearchCredits(): number {
  return quote(PRICE_ITEM);
}

export async function researchKeywords(accountId: string | null, request: KeywordRequest): Promise<KeywordsResult> {
  const cred = dataForSeoCredentials();
  if (!cred || !accountId) return { tipo: "falha", motivo: "provedor" };
  const market = isOnline(request) ? onlineMarket(request.country) : null;
  if (isOnline(request) && !market) return { tipo: "falha", motivo: "local" };

  const cfg = configuration();
  const key = cacheKey(request, cfg.pais, cfg.idioma);
  const stored = fresh(key);
  if (stored) return alreadyRead(stored);

  const doneItems = await db.providerCall.count({
    where: { accountId, provider: "dataforseo", endpoint: ENDPOINT_VOLUME, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (doneItems >= cfg.dailyLimit) return { tipo: "falha", motivo: "limite" };

  const reference = chargeReference("keywords", key);
  const spent = await spendCredits(accountId, PRICE_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return { tipo: "falha", motivo: "saldo", balance: spent.balance };

  let level: LocalAds["nivel"] = "pais";
  const call = callFrom(accountId, cred);
  const run = (): Promise<KeywordResearch> => {
    if (isOnline(request)) return runOnlineResearch(request, market!.language, countrySource(call, market!));
    return runResearch(request, citySource(call, (found) => (level = found)));
  };
  try {
    const research = await run();
    if (!research.ok) {
      await refund(accountId, spent.charged, reference);
      return { tipo: "vazio" };
    }
    keep(key, { em: Date.now(), research, nivel: level, related: null });
    return { tipo: "real", research, nivel: level, related: null, charged: spent.charged };
  } catch (e) {
    await refund(accountId, spent.charged, reference);
    if (e instanceof SourceFailure) {
      console.error(`[keywords] DataForSEO: ${e.message}`);
      return { tipo: "falha", motivo: e.motivo };
    }
    throw e;
  }
}

export type RelatedResult =
  | { readonly ok: true; readonly research: ResearchReady; readonly level: LocalAds["nivel"]; readonly related: RelatedKeywords; readonly charged: number }
  | { readonly ok: false; readonly code: "base" | "provider" | "place" }
  | { readonly ok: false; readonly code: "balance"; readonly balance: number };

export function moreKeywordsCredits(): number {
  return quote(MORE_ITEM);
}

function relatedIdeas(call: Call, request: KeywordRequest, market: OnlineMarket | null) {
  if (!isOnline(request)) {
    const city = citySource(call, () => undefined);
    return (seeds: readonly string[]) => city.related(seeds, request.perfil.cidade);
  }
  const country = countrySource(call, market!);
  return (seeds: readonly string[]) => country.ideas(seeds);
}

export async function researchRelated(accountId: string, request: KeywordRequest): Promise<RelatedResult> {
  const cred = dataForSeoCredentials();
  if (!cred) return { ok: false, code: "provider" };
  const market = isOnline(request) ? onlineMarket(request.country) : null;
  if (isOnline(request) && !market) return { ok: false, code: "place" };
  const cfg = configuration();
  const key = cacheKey(request, cfg.pais, cfg.idioma);
  const base = fresh(key);
  if (!base) return { ok: false, code: "base" };
  const { research, nivel: level } = base;
  if (base.related) return { ok: true, research, level, related: base.related, charged: 0 };

  const reference = chargeReference("keywords-more", key);
  const spent = await spendCredits(accountId, MORE_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance };
  try {
    const terms = await findRelated(request, research.termos, relatedIdeas(callFrom(accountId, cred), request, market));
    const refunded = terms.length < RELATED_MIN;
    if (refunded) await refund(accountId, spent.charged, reference, MORE_ITEM);
    const related = { terms, refunded };
    keep(key, { ...base, em: Date.now(), related });
    return { ok: true, research, level, related, charged: refunded ? 0 : spent.charged };
  } catch (e) {
    await refund(accountId, spent.charged, reference, MORE_ITEM);
    if (e instanceof SourceFailure) {
      console.error(`[keywords] DataForSEO related: ${e.message}`);
      return { ok: false, code: e.motivo === "local" ? "place" : "provider" };
    }
    throw e;
  }
}

export function keywordVolumeCredits(): number {
  return quote(VOLUME_ITEM);
}

export function keywordVolumeOn(): boolean {
  return dataForSeoCredentials() !== null;
}

export type VolumeRow = { keyword: string; volume: number | null; cpc: number | null };

export type VolumeResult =
  | { ok: true; rows: VolumeRow[]; level: "city" | "country"; charged: number }
  | { ok: false; code: "off" | "empty" | "limit" | "provider" | "local" | "repeat" }
  | { ok: false; code: "balance"; balance: number };

export type VolumePlace = City | { readonly country: string };

export async function readKeywordVolumes(accountId: string, place: VolumePlace, keywords: readonly string[], key: string): Promise<VolumeResult> {
  const cred = dataForSeoCredentials();
  if (!cred) return { ok: false, code: "off" };
  const market = typeof place === "string" ? null : onlineMarket(place.country);
  if (typeof place !== "string" && !market) return { ok: false, code: "local" };
  const accepted = acceptedKeywords(keywords).slice(0, VOLUME_READ_MAX);
  if (!accepted.length) return { ok: false, code: "empty" };
  const cfg = configuration();
  const doneItems = await db.providerCall.count({
    where: { accountId, provider: "dataforseo", endpoint: ENDPOINT_VOLUME, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (doneItems >= cfg.dailyLimit) return { ok: false, code: "limit" };
  const reference = `keyword-volume:${key.slice(0, 80)}`;
  const spent = await spendCredits(accountId, VOLUME_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance };
  if (spent.charged === 0 && quote(VOLUME_ITEM) > 0) return { ok: false, code: "repeat" };
  let level = "pais" as LocalAds["nivel"];
  const call = callFrom(accountId, cred);
  const read = () => {
    if (typeof place !== "string") return countrySource(call, market!).volume(accepted);
    return citySource(call, (found) => (level = found)).volume({ palavras: accepted, cidade: place });
  };
  try {
    const metrics = readGoogleAdsResult(await read());
    const byKey = new Map(metrics.map((m) => [foldKey(m.keyword), m]));
    const rows = accepted.map((keyword) => {
      const metric = byKey.get(foldKey(keyword));
      return { keyword, volume: metric && metric.volume.tipo === "numero" ? metric.volume.valor : null, cpc: metric?.cpc ?? null };
    });
    return { ok: true, rows, level: level === "cidade" ? "city" : "country", charged: spent.charged };
  } catch (e) {
    await refund(accountId, spent.charged, reference, VOLUME_ITEM);
    if (e instanceof SourceFailure) {
      console.error(`[keywords] DataForSEO volume: ${e.message}`);
      return { ok: false, code: e.motivo === "local" ? "local" : "provider" };
    }
    throw e;
  }
}
