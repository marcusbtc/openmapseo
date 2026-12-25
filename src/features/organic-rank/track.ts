import { shareCredits, sharesOf } from "@/features/credits/share";
import { chargedWork } from "@/features/gbp/charged-work";
import { quote } from "@/features/gbp/prices";
import { firstTaskStatus } from "@/platform/dataforseo/queue";

import { readSerp, clearKeywords, serpTask, type Device, type RankReading, type Country } from "./read";

export type RankProfile = { id: string; site: string };

export type StoredRow = {
  accountId: string;
  profileId: string;
  run: string;
  keyword: string;
  country: Country;
  device: Device;
  domain: string;
  ok: boolean;
  reading: RankReading | null;
  error: string | null;
  creditos: number;
  costMicroUsd: number;
  checkedAt: Date;
};

type RankReference = `posicao:${string}`;

export type TrackDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: (task: unknown) => Promise<{ ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null }>;
  alreadyRan: (accountId: string, run: string) => Promise<number>;
  debitar: (accountId: string, quantity: number, reference: RankReference) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  gravar: (rows: StoredRow[]) => Promise<void>;
};

export type TrackResult =
  | { ok: true; feitas: number; falharam: number; achadas: number; charged: number; repetida: boolean }
  | { ok: false; codigo: "saldo"; balance: number; cost: number }
  | { ok: false; codigo: "confirmar"; cost: number }
  | { ok: false; codigo: "sem_acesso" | "sem_palavras" | "invalido" | "api" };

export function runCost(keywords: number): number {
  return keywords > 0 ? quote("posicaoOrganica", keywords) : 0;
}

export async function track(
  input: { accountId: string; perfil: RankProfile; palavras: readonly unknown[]; pais: Country; dispositivo: Device; chave: string; confirmedCost: number },
  deps: TrackDeps,
): Promise<TrackResult> {
  const { accountId, perfil: profile, pais: country, dispositivo: device, chave: key } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, codigo: "invalido" };
  const keywords = clearKeywords(input.palavras);
  if (!keywords.length) return { ok: false, codigo: "sem_palavras" };

  const run = `${profile.id}:${key}`;
  const reference: RankReference = `posicao:${run}`;
  const storedItems = await deps.alreadyRan(accountId, run);
  if (storedItems > 0) return { ok: true, feitas: storedItems, falharam: 0, achadas: 0, charged: 0, repetida: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const cost = runCost(keywords.length);
  if (input.confirmedCost !== cost) return { ok: false, codigo: "confirmar", cost };
  return chargedWork(
    { reference, book: () => deps.debitar(accountId, keywords.length, reference), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference) },
    ({ saldo: balance }): TrackResult => ({ ok: false, codigo: "saldo", balance, cost }),
    async ({ charged, giveBack }): Promise<TrackResult> => {
      if (charged === 0 && cost > 0) return { ok: true, feitas: 0, falharam: 0, achadas: 0, charged: 0, repetida: true };
      const shares = shareCredits(cost, keywords.length);
      const base = { accountId, profileId: profile.id, run, country, device, domain: profile.site, checkedAt: deps.agora() };
      const rows = await Promise.all(keywords.map((keyword, index) => readKeyword({ ...base, keyword }, shares[index] ?? 0, deps)));
      const failed = rows.filter((l) => !l.ok).length;
      const unread = Math.min(charged, sharesOf(shares, (index) => !rows[index]?.ok));
      const kept = charged - (await giveBack(unread));
      try {
        await deps.gravar(rows);
      } catch {
        await giveBack(kept, "reembolso-gravar");
        return { ok: false, codigo: "api" };
      }
      if (failed === rows.length) return { ok: false, codigo: "api" };
      return { ok: true, feitas: rows.length - failed, falharam: failed, achadas: rows.filter((l) => l.reading?.rank != null).length, charged: kept, repetida: false };
    },
  );
}

async function readKeyword(base: Omit<StoredRow, "ok" | "reading" | "error" | "creditos" | "costMicroUsd">, share: number, deps: TrackDeps): Promise<StoredRow> {
  let r: Awaited<ReturnType<TrackDeps["chamar"]>>;
  try {
    r = await deps.chamar(serpTask(base.keyword, base.country, base.device));
  } catch (e) {
    return { ...base, ok: false, reading: null, error: e instanceof Error ? e.message.slice(0, 200) : "falha", creditos: 0, costMicroUsd: 0 };
  }
  const status = firstTaskStatus(r.corpo);
  const reading = r.ok && (status === null || status === 20000) ? readSerp(r.corpo, base.domain) : null;
  if (!reading) {
    const error = r.erro ?? (status !== null && status !== 20000 ? `tarefa ${status}` : "sem resultado");
    return { ...base, ok: false, reading: null, error: error.slice(0, 200), creditos: 0, costMicroUsd: r.costMicroUsd };
  }
  return { ...base, ok: true, reading, error: null, creditos: share, costMicroUsd: r.costMicroUsd };
}
