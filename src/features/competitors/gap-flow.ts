import { chargedWork } from "@/features/gbp/charged-work";

import { competitorsWithSite, siteDomain, type GapReading, type GapKeyword } from "./gap";
import type { CompetitorsReading } from "./model";

export type GapTarget = { id: string; site: string | null };

export type GapResult =
  | { ok: true; repeated: boolean; reading: GapReading; charged: number }
  | { ok: false; code: "invalido" | "sem_perfil" | "sem_site" | "sem_concorrente" | "indisponivel" | "busca" | "vazio" }
  | { ok: false; code: "saldo"; balance: number; price: number };

export type GapDeps = {
  price: number;
  country: string;
  balance(accountId: string): Promise<number>;
  saved(accountId: string, reference: string): Promise<GapReading | null>;
  search(competitor: string, you: string): Promise<{ total: number; palavras: GapKeyword[] } | null>;
  debit(accountId: string, reference: GapReference): Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund(accountId: string, credits: number, reference: string): Promise<void>;
  save(l: { accountId: string; profileId: string; reference: string; reading: GapReading; credits: number }): Promise<void>;
};

const KEY = /^[A-Za-z0-9_-]{8,80}$/;

type GapReference = `lacuna:${string}`;

export function gapReference(key: string): GapReference {
  return `lacuna:${key}`;
}

export async function searchGap(
  request: { accountId: string; target: GapTarget | null; competitors: CompetitorsReading | null; placeId: string; key: string },
  deps: GapDeps,
): Promise<GapResult> {
  if (!KEY.test(request.key) || typeof request.placeId !== "string" || !request.placeId) return { ok: false, code: "invalido" };
  const { target, accountId } = request;
  const reference = gapReference(request.key);
  const existing = await deps.saved(accountId, reference);
  if (existing) return { ok: true, repeated: true, reading: existing, charged: 0 };
  if (!target) return { ok: false, code: "sem_perfil" };
  const you = siteDomain(target.site);
  if (!you) return { ok: false, code: "sem_site" };
  const competitor = request.competitors ? competitorsWithSite(request.competitors, you).find((c) => c.placeId === request.placeId) : undefined;
  if (!competitor) return { ok: false, code: "sem_concorrente" };

  const balance = await deps.balance(accountId);
  if (balance < deps.price) return { ok: false, code: "saldo", balance: balance, price: deps.price };

  let finding: { total: number; palavras: GapKeyword[] } | null;
  try {
    finding = await deps.search(competitor.domain, you);
  } catch {
    return { ok: false, code: "busca" };
  }
  if (!finding) return { ok: false, code: "indisponivel" };
  if (finding.palavras.length === 0) return { ok: false, code: "vazio" };

  const reading: GapReading = {
    version: 1,
    yourDomain: you,
    competitorDomain: competitor.domain,
    competitorName: competitor.name,
    country: deps.country,
    total: finding.total,
    keywords: finding.palavras,
  };
  return chargedWork(
    { reference, book: () => deps.debit(accountId, reference), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference) },
    ({ saldo }) => ({ ok: false, codigo: "saldo", balance: saldo, preco: deps.price }),
    async ({ charged }) => {
      await deps.save({ accountId, profileId: target.id, reference, reading: reading, credits: charged });
      return { ok: true, repetida: false, leitura: reading, charged };
    },
  );
}
