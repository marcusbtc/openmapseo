import "server-only";

import { z } from "zod";

import { quote } from "@/features/gbp/prices";
import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/platform/money";
import { readBalance } from "@/features/gbp/balance";
import { askThenPay, spendCredits } from "@/features/gbp/charges";
import { dataForSeoCredentials } from "@/features/engines/store";
import { cityLocationCode } from "@/features/keywords/city-location";
import { cityCenter } from "@/platform/geocode/city";

import { EXTENSION_SOURCE, type ExtensionList } from "./extension-list";
import { replySearch, type SavedSearch, type SearchDeps, type SearchResponse } from "./flow";
import type { LeadBusiness } from "./types";

export type { SearchResponse as SearchAnswer };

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
  source: LeadSource;
  createdAt: string;
};

export type LeadSource = "search" | "extension";

export type OpenedList = { id: string; term: string; city: string; source: LeadSource; items: LeadBusiness[] };

function sourceOf(value: string): LeadSource {
  return value === EXTENSION_SOURCE ? "extension" : "search";
}

function readItems(result: unknown): LeadBusiness[] {
  const read = z.array(businessSchema).safeParse(result);
  return read.success ? read.data : [];
}

export function searchEnabled(): boolean {
  return dataForSeoCredentials() !== null;
}

export async function listSearches(accountId: string): Promise<SearchSummary[]> {
  const rows = await db.leadSearch.findMany({
    where: { accountId, OR: [{ cost: { gt: 0 }, country: { not: null } }, { source: EXTENSION_SOURCE }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 8,
    select: { id: true, term: true, city: true, country: true, found: true, refunded: true, cost: true, source: true, createdAt: true },
  });
  return rows.map((row) => ({ ...row, source: sourceOf(row.source), createdAt: row.createdAt.toISOString() }));
}

export async function openList(accountId: string, id: string): Promise<OpenedList | null> {
  const row = await db.leadSearch.findFirst({ where: { id, accountId }, select: { id: true, term: true, city: true, source: true, result: true } });
  if (!row) return null;
  return { id: row.id, term: row.term, city: row.city, source: sourceOf(row.source), items: readItems(row.result) };
}

export async function saveExtensionList(accountId: string, list: Extract<ExtensionList, { ok: true }>): Promise<{ id: string; repeated: boolean }> {
  const before = await db.leadSearch.findUnique({ where: { accountId_key: { accountId, key: list.key } }, select: { id: true } });
  if (before) return { id: before.id, repeated: true };
  try {
    const row = await db.leadSearch.create({
      data: {
        accountId,
        key: list.key,
        term: list.search,
        city: "",
        country: null,
        limit: list.items.length,
        found: list.items.length,
        refunded: list.items.length,
        cost: 0,
        source: EXTENSION_SOURCE,
        result: list.items,
      },
      select: { id: true },
    });
    return { id: row.id, repeated: false };
  } catch (error) {
    const stored = single(error) ? await db.leadSearch.findUnique({ where: { accountId_key: { accountId, key: list.key } }, select: { id: true } }) : null;
    if (stored) return { id: stored.id, repeated: true };
    throw error;
  }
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
    custo: quote("leads"),
    credentials: searchEnabled,
    cityCode: cityLocationCode,
    cityCenter,
    saldo: readBalance,
    saved,
    async chamar(endpoint, body) {
      const cred = dataForSeoCredentials();
      if (!cred) return { ok: false, corpo: null };
      const r = await callDataForSeo({ endpoint, body, quotedCostMicroUsd: microUsd(0) }, { fetch, access: cred });
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint,
          costMicroUsd: r.registro.costMicroUsd,
          durationMs: r.registro.durationMs,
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
        return spend.ok ? { ok: true, balance: spend.balance, charged: spend.charged } : { ok: false, balance: spend.balance };
      } catch (error) {
        if (single(error)) return { ok: true, balance: await readBalance(account), charged: 0 };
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
            cost: quote("leads"),
            result: finding.items,
          },
          select: { id: true },
        });
      } catch (error) {
        const existing = single(error) ? await saved(account, request.chave) : null;
        if (existing) return { id: existing.id };
        throw error;
      }
    },
  };
}

export async function executeSearch(accountId: string, input: unknown): Promise<SearchResponse> {
  const request = requestSchema.safeParse(input);
  if (!request.success) return { ok: false, erro: "consulta_invalida" };
  const { data } = request;
  return askThenPay(accountId, "leads", `leads:${data.chave}`, () => replySearch(accountId, data, storeDeps(accountId)), (balance) => ({ ok: false, erro: "saldo_insuficiente", balance }));
}
