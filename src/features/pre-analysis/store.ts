import "server-only";

import { fetchPage } from "@/features/site-audit/fetch-page";
import { callDataForSeo, type DataForSeoCall } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/platform/money";
import { readBalance } from "@/features/gbp/balance";
import { askThenPay, spendCredits } from "@/features/gbp/charges";
import { dataForSeoCredentials } from "@/features/engines/store";
import { cityCenter } from "@/platform/geocode/city";

import { businessSearchPrice, businessSearchReference, searchBusinesses, type BusinessQuery, type BusinessSearchDeps, type BusinessSearchResult } from "./business-search";
import { charge, DEPTH_PRICE_ITEM } from "./price";
import { paidPreAnalysis, preAnalysisReference, type DepsPreReal, type LivePreAnalysisFailure } from "./real";
import { snapshotFromPreAnalysis } from "./snapshot";
import { resolvePlaceInput, type ResolvedPlace } from "./target";
import type { Readings, Request } from "./types";

async function callProvider(accountId: string, endpoint: string, body: unknown[] | undefined, hints?: DataForSeoCall["hints"]) {
  const cred = dataForSeoCredentials();
  if (!cred) return { ok: false, corpo: null, erro: "DataForSEO not configured" };
  const get = body === undefined;
  const r = await callDataForSeo({ endpoint, body, quotedCostMicroUsd: microUsd(0), metodo: get ? "GET" : "POST", hints }, { fetch, access: cred });
  if (!get || r.registro.costMicroUsd > 0) {
    await db.providerCall.create({
      data: {
        accountId,
        provider: "dataforseo",
        endpoint: endpoint.split("/task_get/")[0],
        costMicroUsd: r.registro.costMicroUsd,
        durationMs: r.registro.durationMs,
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
    saldo: readBalance,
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
      const item = DEPTH_PRICE_ITEM[request.profundidade];
      const r = await spendCredits(account, item, 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
  };
}

async function saveSnapshot(accountId: string, request: Request, readings: Readings): Promise<string> {
  const row = await db.preAnalysisSnapshot.create({
    data: { accountId, placeId: request.placeId, name: readings.listing.nome.slice(0, 200), depth: request.profundidade, dataJson: JSON.stringify(snapshotFromPreAnalysis(readings)) },
  });
  return row.id;
}

export async function writeAccountPreAnalysis<Document extends object>(accountId: string, request: Request, key: string, language: string, write: (readings: Readings) => Promise<Document>) {
  const input = { accountId, pedido: request, chave: key, language };
  const result = await askThenPay(
    accountId,
    DEPTH_PRICE_ITEM[request.profundidade],
    preAnalysisReference(request, key),
    () => paidPreAnalysis(input, storeDeps(accountId), async (readings) => ({ readings, document: await write(readings) })),
    (balance): LivePreAnalysisFailure => ({ ok: false, codigo: "saldo", saldo: balance, preco: charge(request.profundidade).credits }),
  );
  if (!result.ok) return result;
  const snapshotId = await saveSnapshot(accountId, request, result.readings).catch(() => null);
  return { ok: true as const, charged: result.charged, document: result.document, snapshotId };
}

export async function searchAccountBusinesses(accountId: string, query: BusinessQuery, key: string): Promise<BusinessSearchResult> {
  const deps: BusinessSearchDeps = {
    credentials: () => dataForSeoCredentials() !== null,
    balance: readBalance,
    cityCenter: (country, city) => cityCenter(country, city),
    async call(endpoint, body) {
      const r = await callProvider(accountId, endpoint, body, { country: query.country });
      return { ok: r.ok, body: r.corpo };
    },
    async spend(account, reference) {
      const r = await spendCredits(account, "businessSearch", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, balance: r.balance };
    },
  };
  return askThenPay(
    accountId,
    "businessSearch",
    businessSearchReference(key),
    () => searchBusinesses(accountId, query, key, deps),
    (balance) => ({ ok: false, code: "balance", balance, price: businessSearchPrice() }),
  );
}

export function resolvePlace(raw: string): Promise<ResolvedPlace> {
  return resolvePlaceInput(raw);
}
