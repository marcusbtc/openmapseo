import "server-only";

import { fetchPage } from "@/features/site-audit/fetch-page";
import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/features/gbp/money";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { cityCenter } from "@/platform/geocode/city";

import { searchBusinesses, type BusinessQuery, type BusinessSearchResult } from "./business-search";
import { paidPreAnalysis, type DepsPreReal } from "./real";
import { snapshotFromPreAnalysis } from "./snapshot";
import { resolvePlaceInput, type ResolvedPlace } from "./target";
import type { Readings, Request } from "./types";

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

async function saveSnapshot(accountId: string, request: Request, readings: Readings): Promise<string> {
  const row = await db.preAnalysisSnapshot.create({
    data: { accountId, placeId: request.placeId, name: readings.ficha.nome.slice(0, 200), depth: request.profundidade, dataJson: JSON.stringify(snapshotFromPreAnalysis(readings)) },
  });
  return row.id;
}

export async function writeAccountPreAnalysis<Document extends object>(accountId: string, request: Request, key: string, language: string, write: (readings: Readings) => Promise<Document>) {
  const result = await paidPreAnalysis({ accountId, pedido: request, chave: key, language }, storeDeps(accountId), async (readings) => ({ readings, document: await write(readings) }));
  if (!result.ok) return result;
  const snapshotId = await saveSnapshot(accountId, request, result.readings).catch(() => null);
  return { ok: true as const, charged: result.charged, document: result.document, snapshotId };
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
