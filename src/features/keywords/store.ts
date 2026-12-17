import "server-only";

import { createHash } from "node:crypto";

import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import { microUsd } from "@/features/gbp/money";
import { quote } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";

import { ENDPOINT_VOLUME, SourceFailure, dataForSeoSource, type Call, type LocalAds } from "./dataforseo";
import { runResearch } from "./search";
import { termKey, type ResearchRequest, type ResearchReady } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 200;
const DEFAULT_DAILY_LIMIT = 30;
const PRICE_ITEM = "palavrasLocal" as const;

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

function cacheKey(request: ResearchRequest, country: string, language: string): string {
  const list = (items: readonly string[]) => items.map(termKey).filter(Boolean).sort();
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

function callFrom(accountId: string, login: string, password: string): Call {
  return async (endpoint, body) => {
    const r = await callDataForSeo(
      { endpoint, body, quotedCostMicroUsd: microUsd(0), metodo: body === undefined ? "GET" : "POST" },
      { fetch, login, password: password },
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

async function refund(accountId: string, credits: number, reference: string): Promise<void> {
  if (credits <= 0) return;
  const refundReference = `${reference}:refund`;
  await db.$transaction(async (tx) => {
    const done = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference: refundReference } } });
    if (done) return;
    const row = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const after = row.balance + credits;
    await tx.creditBalance.update({ where: { accountId }, data: { balance: after } });
    await tx.creditMovement.create({ data: { accountId, type: "reembolso", credits, item: PRICE_ITEM, reference: refundReference, balanceAfter: after } });
  });
}

export function storedResearch(request: ResearchRequest): KeywordsResult | null {
  const cfg = configuration();
  const stored = CACHE.get(cacheKey(request, cfg.pais, cfg.idioma));
  return stored && Date.now() - stored.em < DAY_MS ? { tipo: "real", research: stored.research, nivel: stored.nivel, charged: 0 } : null;
}

export function keywordResearchCredits(): number {
  return quote(PRICE_ITEM);
}

export async function researchKeywords(accountId: string | null, request: ResearchRequest): Promise<KeywordsResult> {
  const cred = dataForSeoCredentials();
  if (!cred || !accountId) return { tipo: "falha", motivo: "provedor" };

  const cfg = configuration();
  const key = cacheKey(request, cfg.pais, cfg.idioma);
  const stored = CACHE.get(key);
  if (stored && Date.now() - stored.em < DAY_MS) return { tipo: "real", research: stored.research, nivel: stored.nivel, charged: 0 };

  const doneItems = await db.providerCall.count({
    where: { accountId, provider: "dataforseo", endpoint: ENDPOINT_VOLUME, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (doneItems >= cfg.dailyLimit) return { tipo: "falha", motivo: "limite" };

  const base = `keywords:${createHash("sha256").update(key).digest("hex").slice(0, 24)}:${new Date().toISOString().slice(0, 10)}`;
  const refunds = await db.creditMovement.count({ where: { accountId, type: "reembolso", reference: { startsWith: `${base}:` } } });
  const reference = `${base}:${refunds}`;
  const spent = await spendCredits(accountId, PRICE_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return { tipo: "falha", motivo: "saldo", balance: spent.balance };

  let level: LocalAds["nivel"] = "pais";
  const source = dataForSeoSource({
    chamar: callFrom(accountId, cred.login, cred.senha),
    pais: cfg.pais,
    idioma: cfg.idioma,
    locationsCache: LOCATIONS,
    onResolveLocation: (local) => {
      level = local.nivel;
    },
  });
  try {
    const research = await runResearch(request, source);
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
