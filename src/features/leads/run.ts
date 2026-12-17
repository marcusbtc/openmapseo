import "server-only";

import { z } from "zod";

import { leadsSearchCost } from "@/features/billing/credits/debit";
import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/features/gbp/money";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { cityLocationCode } from "@/features/keywords/city-location";
import { cityCenter } from "@/platform/geocode/city";

import { replySearch, type SavedSearch, type SearchDeps, type SearchResponse } from "./flow";
import type { LeadBusiness } from "./types";

export type { SearchResponse as RespostaBusca };

const requestSchema = z.object({
  term: z.string().max(80),
  city: z.string().max(60),
  country: z.string().max(2),
  limite: z.number().int(),
  chave: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
});

const businessSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  address: z.string(),
  phone: z.string(),
  site: z.string(),
  rating: z.number().nullable(),
  reviewCount: z.number(),
  claimed: z.boolean().nullable(),
  placeId: z.string().nullable(),
  mapsLink: z.string(),
});

export type SearchSummary = {
  id: string;
  term: string;
  city: string;
  country: string | null;
  found: number;
  refunded: number;
  cost: number;
  createdAt: string;
};

function readItems(result: unknown): LeadBusiness[] {
  const read = z.array(businessSchema).safeParse(result);
  return read.success ? read.data : [];
}

export async function readBalance(accountId: string): Promise<number> {
  const balance = await db.creditBalance.findUnique({ where: { accountId } });
  return balance?.balance ?? 0;
}

export function searchEnabled(): boolean {
  return dataForSeoCredentials() !== null;
}

export async function listSearches(accountId: string): Promise<SearchSummary[]> {
  const rows = await db.leadSearch.findMany({
    where: { accountId, cost: { gt: 0 }, country: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, term: true, city: true, country: true, found: true, refunded: true, cost: true, createdAt: true },
  });
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function readSearch(accountId: string, id: string): Promise<LeadBusiness[] | null> {
  const search = await db.leadSearch.findFirst({ where: { id, accountId }, select: { result: true } });
  if (!search) return null;
  return readItems(search.result);
}

async function saved(accountId: string, key: string): Promise<SavedSearch | null> {
  const search = await db.leadSearch.findUnique({ where: { accountId_key: { accountId, key } } });
  if (!search) return null;
  return { id: search.id, found: search.found, refunded: search.refunded, items: readItems(search.result) };
}

function single(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "P2002");
}

function storeDeps(accountId: string): SearchDeps {
  return {
    custo: leadsSearchCost(),
    credentials: searchEnabled,
    cityCode: cityLocationCode,
    cityCenter,
    saldo: readBalance,
    saved,
    async chamar(endpoint, body) {
      const cred = dataForSeoCredentials();
      if (!cred) return { ok: false, corpo: null };
      const r = await callDataForSeo({ endpoint, body, quotedCostMicroUsd: microUsd(0) }, { fetch, login: cred.login, password: cred.senha });
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint,
          costMicroUsd: r.registro.costMicroUsd,
          credits: 0,
          httpStatus: r.registro.statusHttp,
          taskId: r.registro.taskId,
          error: r.registro.error,
        },
      });
      return { ok: r.registro.ok, corpo: r.body };
    },
    async debitar(account, key, finding) {
      try {
        const spend = await spendCredits(account, "leads", 1, `leads:${key}`, finding);
        return spend.ok ? { ok: true, saldo: spend.balance, charged: spend.charged } : { ok: false, saldo: spend.balance };
      } catch (error) {
        if (single(error)) return { ok: true, saldo: await readBalance(account), charged: 0 };
        throw error;
      }
    },
    async apagar(account, id) {
      await db.leadSearch.deleteMany({ where: { id, accountId: account } });
    },
    async gravar(account, request, finding) {
      try {
        return await db.leadSearch.create({
          data: {
            accountId: account,
            key: request.chave,
            term: request.term.trim(),
            city: request.city.trim(),
            country: request.country,
            limit: request.limite,
            found: finding.found,
            refunded: finding.items.length,
            cost: leadsSearchCost(),
            result: finding.items,
          },
          select: { id: true },
        });
      } catch (error) {
        const ja = single(error) ? await saved(account, request.chave) : null;
        if (ja) return { id: ja.id };
        throw error;
      }
    },
  };
}

export async function executeSearch(accountId: string, input: unknown): Promise<SearchResponse> {
  const request = requestSchema.safeParse(input);
  if (!request.success) return { ok: false, erro: "consulta_invalida" };
  return replySearch(accountId, request.data, storeDeps(accountId));
}
