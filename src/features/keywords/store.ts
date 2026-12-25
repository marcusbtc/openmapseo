import "server-only";

import { createHash } from "node:crypto";

import { callDataForSeo, type DataForSeoAccess } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { chargedWork } from "@/features/gbp/charged-work";
import { creditCharge, repeatableCharge } from "@/features/gbp/credit-charge";
import { microUsd } from "@/platform/money";
import { quote } from "@/features/gbp/prices";
import { dataForSeoCredentials } from "@/features/engines/store";

import { ENDPOINT_VOLUME, SourceFailure, acceptedKeywords, dataForSeoSource, type Call, type LocalAds } from "./dataforseo";
import { readGoogleAdsResult } from "./google-ads";
import { countrySource, onlineMarket, runOnlineResearch, type OnlineMarket } from "./online";
import { ideasInTurn, type HintedCall } from "./ideas-in-turn";
import { findRelated, namesOf, RELATED_MIN } from "./related";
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
  | { readonly tipo: "real"; readonly research: ResearchReady; readonly nivel: LocalAds["level"]; readonly charged: number; readonly related: RelatedKeywords | null }
  | { readonly tipo: "falha"; readonly motivo: "limite" | "provedor" | "local" }
  | { readonly tipo: "falha"; readonly motivo: "saldo"; readonly balance: number }
  | { readonly tipo: "vazio" };

type Stored = { readonly at: number; readonly research: ResearchReady; readonly level: LocalAds["level"]; readonly related: RelatedKeywords | null };

const CACHE = new Map<string, Stored>();
const LOCATIONS = new Map<string, readonly unknown[]>();

function configuration() {
  const limit = Number.parseInt(process.env.DATAFORSEO_KEYWORDS_DAILY_LIMIT?.trim() ?? "", 10);
  return {
    country: (process.env.DATAFORSEO_KEYWORDS_COUNTRY?.trim() || "BR").toUpperCase(),
    language: (process.env.DATAFORSEO_KEYWORDS_LANGUAGE?.trim() || "pt").toLowerCase(),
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

function callFrom(accountId: string, access: DataForSeoAccess): HintedCall {
  return async (endpoint, body, hints) => {
    const r = await callDataForSeo(
      { endpoint, body, hints, quotedCostMicroUsd: microUsd(0), metodo: body === undefined ? "GET" : "POST" },
      { fetch, access },
    );
    if (body !== undefined) {
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint,
          costMicroUsd: r.registro.costMicroUsd,
          durationMs: r.registro.durationMs,
          httpStatus: r.registro.statusHttp,
          taskId: r.registro.taskId,
          error: r.registro.error,
        },
      });
    }
    return { ok: r.registro.ok, corpo: r.body, erro: r.registro.error };
  };
}

function citySource(call: Call, onLevel: (level: LocalAds["level"]) => void) {
  const { country, language } = configuration();
  return dataForSeoSource({ chamar: call, pais: country, idioma: language, locationsCache: LOCATIONS, onResolveLocation: (local) => onLevel(local.level) });
}

function fresh(key: string): Stored | null {
  const stored = CACHE.get(key);
  return stored && Date.now() - stored.at < DAY_MS ? stored : null;
}

function alreadyRead({ research, level, related }: Stored): KeywordsResult {
  return { tipo: "real", research, nivel: level, related, charged: 0 };
}

function chargeReference<Kind extends "keywords" | "keywords-more">(kind: Kind, key: string): `${Kind}:${string}` {
  return `${kind}:${createHash("sha256").update(key).digest("hex").slice(0, 24)}:${new Date().toISOString().slice(0, 10)}`;
}

export function storedResearch(request: KeywordRequest): KeywordsResult | null {
  const cfg = configuration();
  const stored = fresh(cacheKey(request, cfg.country, cfg.language));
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
  const key = cacheKey(request, cfg.country, cfg.language);
  const stored = fresh(key);
  if (stored) return alreadyRead(stored);

  const doneItems = await db.providerCall.count({
    where: { accountId, provider: "dataforseo", endpoint: ENDPOINT_VOLUME, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (doneItems >= cfg.dailyLimit) return { tipo: "falha", motivo: "limite" };

  let level: LocalAds["level"] = "pais";
  const call = callFrom(accountId, cred);
  const run = (): Promise<KeywordResearch> => {
    if (isOnline(request)) return runOnlineResearch(request, market!.language, countrySource(call, market!));
    return runResearch(request, citySource(call, (found) => (level = found)));
  };
  const answered = (answer: KeywordsResult) => ({ ok: answer.tipo === "real", answer });
  const { answer } = await chargedWork(
    repeatableCharge({ accountId, item: PRICE_ITEM, reference: chargeReference("keywords", key), source: "real" }),
    ({ balance }) => answered({ tipo: "falha", motivo: "saldo", balance }),
    async ({ charged }) => {
      try {
        const research = await run();
        if (!research.ok) return answered({ tipo: "vazio" });
        keep(key, { at: Date.now(), research, level, related: null });
        return answered({ tipo: "real", research, nivel: level, related: null, charged });
      } catch (e) {
        if (!(e instanceof SourceFailure)) throw e;
        console.error(`[keywords] DataForSEO: ${e.message}`);
        return answered({ tipo: "falha", motivo: e.motivo });
      }
    },
  );
  return answer;
}

export type RelatedResult =
  | { readonly ok: true; readonly research: ResearchReady; readonly level: LocalAds["level"]; readonly related: RelatedKeywords; readonly charged: number }
  | { readonly ok: false; readonly code: "base" | "provider" | "place" }
  | { readonly ok: false; readonly code: "balance"; readonly balance: number };

export function moreKeywordsCredits(): number {
  return quote(MORE_ITEM);
}

function callForIdeas(accountId: string, access: DataForSeoAccess, request: KeywordRequest, known: ResearchReady["termos"]): Call {
  const call = callFrom(accountId, access);
  return "hosted" in access ? ideasInTurn(call, { known: known.map((term) => term.texto), names: namesOf(request) }) : call;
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
  const key = cacheKey(request, cfg.country, cfg.language);
  const base = fresh(key);
  if (!base) return { ok: false, code: "base" };
  const { research, level } = base;
  if (base.related) return { ok: true, research, level, related: base.related, charged: 0 };

  return chargedWork(
    repeatableCharge({ accountId, item: MORE_ITEM, reference: chargeReference("keywords-more", key), source: "real" }),
    ({ balance }) => ({ ok: false, code: "balance", balance }),
    async ({ charged, giveBack }) => {
      try {
        const terms = await findRelated(request, research.termos, relatedIdeas(callForIdeas(accountId, cred, request, research.termos), request, market));
        const kept = terms.length < RELATED_MIN ? charged - (await giveBack(charged)) : charged;
        const related = { terms, refunded: terms.length < RELATED_MIN && kept === 0 };
        keep(key, { ...base, at: Date.now(), related });
        return { ok: true, research, level, related, charged: kept };
      } catch (e) {
        if (!(e instanceof SourceFailure)) throw e;
        console.error(`[keywords] DataForSEO related: ${e.message}`);
        return { ok: false, code: e.motivo === "local" ? "place" : "provider" };
      }
    },
  );
}

export function keywordVolumeCredits(): number {
  return quote(VOLUME_ITEM);
}

export function keywordVolumeOn(): boolean {
  return dataForSeoCredentials() !== null;
}

type VolumeRow = { keyword: string; volume: number | null; cpc: number | null };

type VolumeFailure = { ok: false; code: "off" | "empty" | "limit" | "provider" | "local" | "repeat" } | { ok: false; code: "balance"; balance: number };
type VolumeReading = { ok: true; rows: VolumeRow[]; level: "city" | "country"; charged: number };

export type VolumeResult = VolumeReading | VolumeFailure;

export type VolumePlace = City | { readonly country: string };

export function readKeywordVolumes(accountId: string, place: VolumePlace, keywords: readonly string[], key: string): Promise<VolumeResult> {
  return deliverKeywordVolumes(accountId, place, keywords, key, async (reading) => reading);
}

export async function deliverKeywordVolumes<Outcome extends { ok: boolean }>(
  accountId: string,
  place: VolumePlace,
  keywords: readonly string[],
  key: string,
  deliver: (reading: VolumeReading) => Promise<Outcome>,
): Promise<Outcome | VolumeFailure> {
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
  let level = "pais" as LocalAds["level"];
  const call = callFrom(accountId, cred);
  const read = () => {
    if (typeof place !== "string") return countrySource(call, market!).volume(accepted);
    return citySource(call, (found) => (level = found)).volume({ palavras: accepted, cidade: place });
  };
  return chargedWork(
    creditCharge({ accountId, item: VOLUME_ITEM, reference: `keyword-volume:${key.slice(0, 80)}`, source: "real" }),
    (refusal): VolumeFailure => refusal,
    async ({ charged }): Promise<Outcome | VolumeFailure> => {
      let answer: Awaited<ReturnType<typeof read>>;
      try {
        answer = await read();
      } catch (e) {
        if (!(e instanceof SourceFailure)) throw e;
        console.error(`[keywords] DataForSEO volume: ${e.message}`);
        return { ok: false, code: e.motivo === "local" ? "local" : "provider" };
      }
      const byKey = new Map(readGoogleAdsResult(answer).map((m) => [foldKey(m.keyword), m]));
      const rows = accepted.map((keyword) => {
        const metric = byKey.get(foldKey(keyword));
        return { keyword, volume: metric && metric.volume.tipo === "numero" ? metric.volume.valor : null, cpc: metric?.cpc ?? null };
      });
      return deliver({ ok: true, rows, level: level === "cidade" ? "city" : "country", charged });
    },
  );
}
