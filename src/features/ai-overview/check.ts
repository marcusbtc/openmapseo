import { shareCredits, sharesOf } from "@/features/billing/credits/share";
import { quote } from "@/features/gbp/prices";

import { readResponse, clearSearches, aiRequest, taskStatus, AI_ENGINES, type AiReading, type MotorIa, type AiCountry } from "./read";

export type AiProfile = { id: string; name: string; site: string | null };

export type StoredRow = {
  accountId: string;
  perfilId: string;
  run: string;
  busca: string;
  motor: MotorIa;
  pais: AiCountry;
  ok: boolean;
  leitura: AiReading | null;
  erro: string | null;
  creditos: number;
  costMicroUsd: number;
  feitaEm: Date;
};

export type VerifyDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: (request: { endpoint: string; corpo: unknown }) => Promise<{ ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null }>;
  alreadyRan: (accountId: string, run: string) => Promise<number>;
  debitar: (accountId: string, quantity: number, reference: string) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  gravar: (rows: StoredRow[]) => Promise<void>;
};

export type VerifyResult =
  | { ok: true; feitas: number; falharam: number; citado: number; charged: number; repetida: boolean }
  | { ok: false; codigo: "saldo"; saldo: number; custo: number }
  | { ok: false; codigo: "confirmar"; custo: number }
  | { ok: false; codigo: "sem_acesso" | "sem_buscas" | "sem_motor" | "invalido" | "api" };

export function runCost(searches: number, engines: number): number {
  return searches > 0 && engines > 0 ? quote("visaoIaBusca", searches * engines) : 0;
}

function clearEngines(input: readonly unknown[]): MotorIa[] {
  return AI_ENGINES.filter((m) => input.includes(m));
}

export async function verify(
  input: { accountId: string; perfil: AiProfile; buscas: readonly unknown[]; motores: readonly unknown[]; pais: AiCountry; chave: string; confirmedCost: number },
  deps: VerifyDeps,
): Promise<VerifyResult> {
  const { accountId, perfil, pais, chave } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(chave)) return { ok: false, codigo: "invalido" };
  const searches = clearSearches(input.buscas);
  const engines = clearEngines(input.motores);
  if (!searches.length) return { ok: false, codigo: "sem_buscas" };
  if (!engines.length) return { ok: false, codigo: "sem_motor" };

  const run = `${perfil.id}:${chave}`;
  const reference = `visao-ia:${run}`;
  const storedItems = await deps.alreadyRan(accountId, run);
  if (storedItems > 0) return { ok: true, feitas: storedItems, falharam: 0, citado: 0, charged: 0, repetida: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const cost = runCost(searches.length, engines.length);
  if (input.confirmedCost !== cost) return { ok: false, codigo: "confirmar", custo: cost };
  const debit = await deps.debitar(accountId, searches.length * engines.length, reference);
  if (!debit.ok) return { ok: false, codigo: "saldo", saldo: debit.saldo, custo: cost };

  const shares = shareCredits(cost, searches.length * engines.length);
  const now = deps.agora();
  const pairs = searches.flatMap((search) => engines.map((motor) => ({ busca: search, motor })));
  const rows = await Promise.all(
    pairs.map(async ({ busca, motor }, index): Promise<StoredRow> => {
      const base = { accountId, perfilId: perfil.id, run, busca, motor, pais, feitaEm: now };
      let r: Awaited<ReturnType<VerifyDeps["chamar"]>>;
      try {
        r = await deps.chamar(aiRequest(motor, busca, pais));
      } catch (e) {
        return { ...base, ok: false, leitura: null, erro: e instanceof Error ? e.message.slice(0, 200) : "falha", creditos: 0, costMicroUsd: 0 };
      }
      const status = taskStatus(r.corpo);
      const reading = r.ok && (status === null || status === 20000) ? readResponse(motor, r.corpo, perfil) : null;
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
  if (debit.charged === 0) for (const l of rows) l.creditos = 0;

  try {
    await deps.gravar(rows);
  } catch {
    const rest = debit.charged - giveBack;
    if (rest > 0) await deps.refund(accountId, rest, `reembolso-gravar:${reference}`);
    return { ok: false, codigo: "api" };
  }
  if (failed === rows.length) return { ok: false, codigo: "api" };
  return { ok: true, feitas: rows.length - failed, falharam: failed, citado: rows.filter((l) => l.leitura?.cited).length, charged: debit.charged - giveBack, repetida: false };
}
