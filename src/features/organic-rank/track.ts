import { shareCredits, sharesOf } from "@/features/billing/credits/share";
import { quote } from "@/features/gbp/prices";

import { readSerp, clearKeywords, serpTask, taskStatus, type Device, type RankReading, type Pais } from "./read";

export type RankProfile = { id: string; site: string };

export type StoredRow = {
  accountId: string;
  perfilId: string;
  run: string;
  palavra: string;
  pais: Pais;
  dispositivo: Device;
  dominio: string;
  ok: boolean;
  leitura: RankReading | null;
  erro: string | null;
  creditos: number;
  costMicroUsd: number;
  feitaEm: Date;
};

export type TrackDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: (task: unknown) => Promise<{ ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null }>;
  alreadyRan: (accountId: string, run: string) => Promise<number>;
  debitar: (accountId: string, quantity: number, reference: string) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  gravar: (rows: StoredRow[]) => Promise<void>;
};

export type TrackResult =
  | { ok: true; feitas: number; falharam: number; achadas: number; charged: number; repetida: boolean }
  | { ok: false; codigo: "saldo"; saldo: number; custo: number }
  | { ok: false; codigo: "confirmar"; custo: number }
  | { ok: false; codigo: "sem_acesso" | "sem_palavras" | "invalido" | "api" };

export function runCost(keywords: number): number {
  return keywords > 0 ? quote("posicaoOrganica", keywords) : 0;
}

export async function track(
  input: { accountId: string; perfil: RankProfile; palavras: readonly unknown[]; pais: Pais; dispositivo: Device; chave: string; confirmedCost: number },
  deps: TrackDeps,
): Promise<TrackResult> {
  const { accountId, perfil, pais, dispositivo, chave } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(chave)) return { ok: false, codigo: "invalido" };
  const keywords = clearKeywords(input.palavras);
  if (!keywords.length) return { ok: false, codigo: "sem_palavras" };

  const run = `${perfil.id}:${chave}`;
  const reference = `posicao:${run}`;
  const storedItems = await deps.alreadyRan(accountId, run);
  if (storedItems > 0) return { ok: true, feitas: storedItems, falharam: 0, achadas: 0, charged: 0, repetida: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const cost = runCost(keywords.length);
  if (input.confirmedCost !== cost) return { ok: false, codigo: "confirmar", custo: cost };
  const debit = await deps.debitar(accountId, keywords.length, reference);
  if (!debit.ok) return { ok: false, codigo: "saldo", saldo: debit.saldo, custo: cost };
  if (debit.charged === 0 && cost > 0) return { ok: true, feitas: 0, falharam: 0, achadas: 0, charged: 0, repetida: true };

  const shares = shareCredits(cost, keywords.length);
  const now = deps.agora();
  const rows = await Promise.all(
    keywords.map(async (keyword, index): Promise<StoredRow> => {
      const base = { accountId, perfilId: perfil.id, run, palavra: keyword, pais, dispositivo, dominio: perfil.site, feitaEm: now };
      let r: Awaited<ReturnType<TrackDeps["chamar"]>>;
      try {
        r = await deps.chamar(serpTask(keyword, pais, dispositivo));
      } catch (e) {
        return { ...base, ok: false, leitura: null, erro: e instanceof Error ? e.message.slice(0, 200) : "falha", creditos: 0, costMicroUsd: 0 };
      }
      const status = taskStatus(r.corpo);
      const reading = r.ok && (status === null || status === 20000) ? readSerp(r.corpo, perfil.site) : null;
      if (!reading) {
        const error = r.erro ?? (status !== null && status !== 20000 ? `tarefa ${status}` : "sem resultado");
        return { ...base, ok: false, leitura: null, erro: error.slice(0, 200), creditos: 0, costMicroUsd: r.costMicroUsd };
      }
      return { ...base, ok: true, leitura: reading, erro: null, creditos: shares[index] ?? 0, costMicroUsd: r.costMicroUsd };
    }),
  );

  const failed = rows.filter((l) => !l.ok).length;
  const giveBack = Math.min(debit.charged, sharesOf(shares, (index) => !rows[index]?.ok));
  if (giveBack > 0) await deps.refund(accountId, giveBack, `reembolso:${reference}`);

  try {
    await deps.gravar(rows);
  } catch {
    const rest = debit.charged - giveBack;
    if (rest > 0) await deps.refund(accountId, rest, `reembolso-gravar:${reference}`);
    return { ok: false, codigo: "api" };
  }
  if (failed === rows.length) return { ok: false, codigo: "api" };
  return {
    ok: true,
    feitas: rows.length - failed,
    falharam: failed,
    achadas: rows.filter((l) => l.leitura?.rank != null).length,
    charged: debit.charged - giveBack,
    repetida: false,
  };
}
