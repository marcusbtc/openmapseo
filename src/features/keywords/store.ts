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
import { countrySource, onlineMarket, runOnlineResearch } from "./online";
import { runResearch } from "./search";
import { foldKey, termKey, type City, type KeywordRequest, type KeywordResearch, type OnlineRequest, type ResearchReady } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 200;
const DEFAULT_DAILY_LIMIT = 30;
const PRICE_ITEM = "palavrasLocal" as const;
export const VOLUME_ITEM = "palavrasVolume" as const;
export const VOLUME_READ_MAX = 500;

export type KeywordsResult =
  | { readonly tipo: "real"; readonly research: ResearchReady; readonly nivel: LocalAds["nivel"]; readonly charged: number }
  | { readonly tipo: "falha"; readonly motivo: "limite" | "provedor" | "local" }
  | { readonly tipo: "falha"; readonly motivo: "saldo"; readonly balance: number }
  | { readonly tipo: "vazio" };

type Stored = { readonly em: number; readonly research: ResearchReady; readonly nivel: LocalAds["nivel"] };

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

function isOnline(request: KeywordRequest): request is OnlineRequest {
  return "product" in request;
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

function refund(accountId: string, credits: number, reference: string, item: typeof PRICE_ITEM | typeof VOLUME_ITEM = PRICE_ITEM): Promise<void> {
  return refundCharge(accountId, item, credits, `reembolso:${reference}`);
}

export function storedResearch(request: KeywordRequest): KeywordsResult | null {
  const cfg = configuration();
  const stored = CACHE.get(cacheKey(request, cfg.pais, cfg.idioma));
  return stored && Date.now() - stored.em < DAY_MS ? { tipo: "real", research: stored.research, nivel: stored.nivel, charged: 0 } : null;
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
  const stored = CACHE.get(key);
  if (stored && Date.now() - stored.em < DAY_MS) return { tipo: "real", research: stored.research, nivel: stored.nivel, charged: 0 };

  const doneItems = await db.providerCall.count({
    where: { accountId, provider: "dataforseo", endpoint: ENDPOINT_VOLUME, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (doneItems >= cfg.dailyLimit) return { tipo: "falha", motivo: "limite" };

  const reference = `keywords:${createHash("sha256").update(key).digest("hex").slice(0, 24)}:${new Date().toISOString().slice(0, 10)}`;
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
    keep(key, { em: Date.now(), research, nivel: level });
    return { tipo: "real", research, nivel: level, charged: spent.charged };
  } catch (e) {
    await refund(accountId, spent.charged, reference);
    if (e instanceof SourceFailure) {
      console.error(`[keywords] DataForSEO: ${e.message}`);
      return { tipo: "falha", motivo: e.motivo };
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
