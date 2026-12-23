import "server-only";

import { fetchPage } from "@/features/site-audit/fetch-page";
import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/features/gbp/money";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { cityCenter } from "@/platform/geocode/city";

import { savePreAnalysisSnapshot } from "@/features/proposals/store";

import { searchBusinesses, type BusinessQuery, type BusinessSearchResult } from "./business-search";
import { readLivePreAnalysis, type DepsPreReal, type LivePreAnalysisResult } from "./real";
import { resolvePlaceInput, type ResolvedPlace } from "./target";
import type { Request } from "./types";

async function callProvider(accountId: string, endpoint: string, body: unknown[] | undefined) {
  const cred = dataForSeoCredentials();
  if (!cred) return { ok: false, corpo: null, erro: "DataForSEO not configured" };
  const get = body === undefined;
  const r = await callDataForSeo({ endpoint, body, quotedCostMicroUsd: microUsd(0), metodo: get ? "GET" : "POST" }, { fetch, access: cred });
  if (!get || r.registro.costMicroUsd > 0) {
    await db.providerCall.create({
      data: {
        accountId,
        provider: "dataforseo",
        endpoint: endpoint.split("/task_get/")[0],
        costMicroUsd: r.registro.costMicroUsd,
        credits: 0,
        httpStatus: r.registro.statusHttp,
        taskId: r.registro.taskId,
        error: r.registro.error,
      },
    });
  }
  return { ok: r.registro.ok, corpo: r.body, erro: r.registro.error };
}

function storeDeps(accountId: string): DepsPreReal {
  return {
    credentials: () => dataForSeoCredentials() !== null,
    async saldo(account) {
      const s = await db.creditBalance.findUnique({ where: { accountId: account } });
      return s?.balance ?? 0;
    },
    async alreadyCharged(account, reference) {
      const m = await db.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } }, select: { id: true } });
      return m !== null;
    },
    chamar: (endpoint, body) => callProvider(accountId, endpoint, body),
    async readSite(url) {
      const page = await fetchPage(url);
      return page.status >= 200 && page.status < 300 ? page.html : null;
    },
    agora: () => Date.now(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    async debitar(account, request, reference) {
      const item = request.profundidade === "rapida" ? "preAnaliseRapida" : "preAnaliseCompleta";
      const r = await spendCredits(account, item, 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
  };
}

export async function readAccountPreAnalysis(accountId: string, request: Request, key: string, language: string): Promise<LivePreAnalysisResult & { snapshotId?: string }> {
  const result = await readLivePreAnalysis({ accountId, pedido: request, chave: key, language }, storeDeps(accountId));
  if (!result.ok) return result;
  const snapshotId = await savePreAnalysisSnapshot(accountId, request.placeId, request.profundidade, result.readings).catch(() => undefined);
  return snapshotId ? { ...result, snapshotId } : result;
}

export async function primaryPlaceId(accountId: string, allowed: readonly string[] | null = null): Promise<string | null> {
  const profile = await db.googleProfile.findFirst({
    where: { accountId, active: true, ...(allowed ? { id: { in: [...allowed] } } : {}) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { placeId: true },
  });
  return profile?.placeId ?? null;
}

export async function searchAccountBusinesses(accountId: string, query: BusinessQuery, key: string): Promise<BusinessSearchResult> {
  return searchBusinesses(accountId, query, key, {
    credentials: () => dataForSeoCredentials() !== null,
    async balance(account) {
      const s = await db.creditBalance.findUnique({ where: { accountId: account } });
      return s?.balance ?? 0;
    },
    cityCenter: (country, city) => cityCenter(country, city),
    async call(endpoint, body) {
      const r = await callProvider(accountId, endpoint, body);
      return { ok: r.ok, body: r.corpo };
    },
    async spend(account, reference) {
      const r = await spendCredits(account, "businessSearch", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, balance: r.balance };
    },
  });
}

export function resolvePlace(raw: string): Promise<ResolvedPlace> {
  return resolvePlaceInput(raw);
}
