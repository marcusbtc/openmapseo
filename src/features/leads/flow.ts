import type { Chargeable } from "@/features/billing/credits/source";
import { taskFailed } from "@/platform/dataforseo/queue";

import { checkQuery, businessesFromBody, mapsRequest } from "./maps";
import type { Finding, LeadsQuery, QueryError, LeadBusiness } from "./types";

export type SearchRequest = LeadsQuery & { chave: string };

export type SearchResponse =
  | { ok: false; erro: QueryError | "consulta_invalida" | "sem_acesso" | "sem_permissao" | "api"; saldo?: number }
  | { ok: false; erro: "saldo_insuficiente"; saldo: number }
  | {
      ok: true;
      repetido: boolean;
      custo: number;
      saldo: number | null;
      found: number;
      truncated: boolean;
      items: LeadBusiness[];
      searchId: string | null;
    };

export type SavedSearch = { id: string; found: number; refunded: number; items: LeadBusiness[] };

export type SearchDeps = {
  custo: number;
  credentials: () => boolean;
  saldo: (accountId: string) => Promise<number>;
  saved: (accountId: string, key: string) => Promise<SavedSearch | null>;
  chamar: (endpoint: string, body: unknown[]) => Promise<{ ok: boolean; corpo: unknown }>;
  debitar: (accountId: string, key: string, finding: Finding & Chargeable) => Promise<{ ok: true; saldo: number; charged: number } | { ok: false; saldo: number }>;
  gravar: (accountId: string, request: SearchRequest, finding: Finding & Chargeable) => Promise<{ id: string }>;
  apagar: (accountId: string, id: string) => Promise<void>;
  cityCode?: (country: string, city: string) => Promise<number | null>;
  cityCenter?: (country: string, city: string) => Promise<{ latitude: number; longitude: number } | null>;
};

function fromSaved(b: SavedSearch, balance: number | null): SearchResponse {
  return {
    ok: true,
    repetido: true,
    custo: 0,
    saldo: balance,
    found: b.found,
    truncated: b.found > b.refunded,
    items: b.items,
    searchId: b.id,
  };
}

export async function replySearch(accountId: string, request: SearchRequest, deps: SearchDeps): Promise<SearchResponse> {
  const error = checkQuery(request);
  if (error) return { ok: false, erro: error };

  const before = await deps.saved(accountId, request.chave);
  if (before) return fromSaved(before, await deps.saldo(accountId));

  if (!deps.credentials()) return { ok: false, erro: "sem_acesso" };
  const balance = await deps.saldo(accountId);
  if (balance < deps.custo) return { ok: false, erro: "saldo_insuficiente", saldo: balance };

  const center = deps.cityCenter ? await deps.cityCenter(request.country, request.city.trim()) : null;
  const cityCode = !center && deps.cityCode ? await deps.cityCode(request.country, request.city.trim()) : null;
  const { endpoint, corpo } = mapsRequest(request, cityCode, center);
  const r = await deps.chamar(endpoint, corpo);
  if (!r.ok || taskFailed(r.corpo)) return { ok: false, erro: "api" };

  const read = businessesFromBody(r.corpo, request.limite);
  if (read.found === 0) {
    return { ok: true, repetido: false, custo: 0, saldo: balance, found: 0, truncated: false, items: [], searchId: null };
  }

  const finding: Finding & Chargeable = { source: "real", ...read };
  const search = await deps.gravar(accountId, request, finding);
  const spend = await deps.debitar(accountId, request.chave, finding);
  if (!spend.ok) {
    await deps.apagar(accountId, search.id);
    return { ok: false, erro: "saldo_insuficiente", saldo: spend.saldo };
  }
  return {
    ok: true,
    repetido: spend.charged === 0 && deps.custo > 0,
    custo: spend.charged,
    saldo: spend.saldo,
    found: finding.found,
    truncated: finding.truncated,
    items: finding.items,
    searchId: search.id,
  };
}
