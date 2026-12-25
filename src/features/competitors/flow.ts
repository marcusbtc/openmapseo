import { chargedWork } from "@/features/gbp/charged-work";
import type { Center } from "@/features/grid/model";

import { coordinatesFromMapsLink } from "./coordinates";
import { buildReading, type CompetitorsReading, type MapsPlace, type BaseProfile } from "./model";

export type CompetitorsTarget = BaseProfile & {
  id: string;
  categoria: string | null;
  cidade: string | null;
};

export type CompetitorsSearchResult =
  | { ok: true; repetida: boolean; leitura: CompetitorsReading; charged: number }
  | { ok: false; codigo: "invalido" | "sem_perfil" | "sem_segmento" | "sem_cidade" | "busca" | "vazio" }
  | { ok: false; codigo: "saldo"; saldo: number; preco: number };

export type CompetitorsDeps = {
  preco: number;
  saldo(accountId: string): Promise<number>;
  saved(accountId: string, reference: string): Promise<CompetitorsReading | null>;
  search(search: { accountId: string; term: string; city: string; center: Center | null }): Promise<MapsPlace[]>;
  debitar(accountId: string, reference: CompetitorsReference): Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund(accountId: string, credits: number, reference: string): Promise<void>;
  gravar(l: { accountId: string; perfilId: string; reference: string; leitura: CompetitorsReading; creditos: number }): Promise<void>;
};

const KEY = /^[A-Za-z0-9_-]{8,80}$/;

type CompetitorsReference = `concorrentes:${string}`;

export function keyReference(key: string): CompetitorsReference {
  return `concorrentes:${key}`;
}

export async function searchCompetitors(
  request: { accountId: string; alvo: CompetitorsTarget | null; chave: string },
  deps: CompetitorsDeps,
): Promise<CompetitorsSearchResult> {
  if (!KEY.test(request.chave)) return { ok: false, codigo: "invalido" };
  const { alvo, accountId } = request;
  if (!alvo) return { ok: false, codigo: "sem_perfil" };
  const term = alvo.categoria?.trim();
  const city = alvo.cidade?.trim();
  if (!term) return { ok: false, codigo: "sem_segmento" };
  if (!city) return { ok: false, codigo: "sem_cidade" };

  const reference = keyReference(request.chave);
  const ja = await deps.saved(accountId, reference);
  if (ja) return { ok: true, repetida: true, leitura: ja, charged: 0 };

  const balance = await deps.saldo(accountId);
  if (balance < deps.preco) return { ok: false, codigo: "saldo", saldo: balance, preco: deps.preco };

  let places: MapsPlace[];
  try {
    places = await deps.search({ accountId, term, city, center: coordinatesFromMapsLink(alvo.linkMaps) });
  } catch {
    return { ok: false, codigo: "busca" };
  }
  const reading = buildReading({ perfil: alvo, termo: term, cidade: city, fonte: "dataforseo", places });
  if (reading.competitors.length === 0) return { ok: false, codigo: "vazio" };

  return chargedWork(
    { reference, book: () => deps.debitar(accountId, reference), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference) },
    ({ saldo }) => ({ ok: false, codigo: "saldo", saldo, preco: deps.preco }),
    async ({ charged }) => {
      await deps.gravar({ accountId, perfilId: alvo.id, reference, leitura: reading, creditos: charged });
      return { ok: true, repetida: false, leitura: reading, charged };
    },
  );
}
