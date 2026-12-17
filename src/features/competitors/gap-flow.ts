import { competitorsWithSite, siteDomain, type GapReading, type GapKeyword } from "./gap";
import type { CompetitorsReading } from "./model";

export type GapTarget = { id: string; site: string | null };

export type GapResult =
  | { ok: true; repetida: boolean; leitura: GapReading; charged: number }
  | { ok: false; codigo: "invalido" | "sem_perfil" | "sem_site" | "sem_concorrente" | "indisponivel" | "busca" | "vazio" }
  | { ok: false; codigo: "saldo"; saldo: number; preco: number };

export type GapDeps = {
  preco: number;
  pais: string;
  saldo(accountId: string): Promise<number>;
  saved(accountId: string, reference: string): Promise<GapReading | null>;
  search(competitor: string, you: string): Promise<{ total: number; palavras: GapKeyword[] } | null>;
  debitar(accountId: string, reference: string): Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  gravar(l: { accountId: string; perfilId: string; reference: string; leitura: GapReading; creditos: number }): Promise<void>;
};

const KEY = /^[A-Za-z0-9_-]{8,80}$/;

export function gapReference(key: string): string {
  return `lacuna:${key}`;
}

export async function searchGap(
  request: { accountId: string; alvo: GapTarget | null; concorrentes: CompetitorsReading | null; placeId: string; chave: string },
  deps: GapDeps,
): Promise<GapResult> {
  if (!KEY.test(request.chave) || typeof request.placeId !== "string" || !request.placeId) return { ok: false, codigo: "invalido" };
  const { alvo, accountId } = request;
  const reference = gapReference(request.chave);
  const ja = await deps.saved(accountId, reference);
  if (ja) return { ok: true, repetida: true, leitura: ja, charged: 0 };
  if (!alvo) return { ok: false, codigo: "sem_perfil" };
  const you = siteDomain(alvo.site);
  if (!you) return { ok: false, codigo: "sem_site" };
  const competitor = request.concorrentes ? competitorsWithSite(request.concorrentes, you).find((c) => c.placeId === request.placeId) : undefined;
  if (!competitor) return { ok: false, codigo: "sem_concorrente" };

  const balance = await deps.saldo(accountId);
  if (balance < deps.preco) return { ok: false, codigo: "saldo", saldo: balance, preco: deps.preco };

  let finding: { total: number; palavras: GapKeyword[] } | null;
  try {
    finding = await deps.search(competitor.dominio, you);
  } catch {
    return { ok: false, codigo: "busca" };
  }
  if (!finding) return { ok: false, codigo: "indisponivel" };
  if (finding.palavras.length === 0) return { ok: false, codigo: "vazio" };

  const reading: GapReading = {
    version: 1,
    yourDomain: you,
    competitorDomain: competitor.dominio,
    competitorName: competitor.nome,
    country: deps.pais,
    total: finding.total,
    keywords: finding.palavras,
  };
  const spend = await deps.debitar(accountId, reference);
  if (!spend.ok) return { ok: false, codigo: "saldo", saldo: spend.saldo, preco: deps.preco };
  await deps.gravar({ accountId, perfilId: alvo.id, reference, leitura: reading, creditos: spend.charged });
  return { ok: true, repetida: false, leitura: reading, charged: spend.charged };
}
