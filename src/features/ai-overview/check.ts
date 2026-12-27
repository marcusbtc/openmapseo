import { firstTaskStatus } from "@/platform/dataforseo/queue";
import { chargedGroups, keptTotal, refundKept, settlePieces, type AiReference, type Debit, type PaidGroup, type Refund } from "./charges";
import { withAnalysis } from "./mentions";
import { groupsCost, priceGroups } from "./price-groups";
import { readResponse, clearSearches, aiRequest, AI_ENGINES, ENGINE_PRICE_ITEM, type AiReading, type MotorIa, type AiCountry } from "./read";

type AiProfile = { id: string; name: string; site: string | null; city?: string | null };

export type StoredRow = {
  accountId: string;
  profileId: string;
  run: string;
  search: string;
  engine: MotorIa;
  country: AiCountry;
  ok: boolean;
  reading: AiReading | null;
  error: string | null;
  credits: number;
  costMicroUsd: number;
  checkedAt: Date;
};

type AiCall = (request: { endpoint: string; corpo: unknown }, engine: MotorIa) => Promise<{ ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null }>;

export type VerifyDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: AiCall;
  alreadyRan: (accountId: string, run: string) => Promise<number>;
  debitar: Debit;
  refund: Refund;
  gravar: (rows: StoredRow[]) => Promise<void>;
  known?: (accountId: string, profileId: string) => Promise<string[]>;
};

export type VerifyResult =
  | { ok: true; checked: number; failed: number; cited: number; charged: number; repeated: boolean }
  | { ok: false; codigo: "saldo"; balance: number; cost: number }
  | { ok: false; codigo: "confirmar"; cost: number }
  | { ok: false; codigo: "sem_acesso" | "sem_buscas" | "sem_motor" | "invalido" | "api" };

export function runCost(searches: number, engines: readonly MotorIa[]): number {
  return groupsCost(priceGroups(searches, engines));
}

export function clearEngines(input: readonly unknown[]): MotorIa[] {
  return AI_ENGINES.filter((m) => input.includes(m));
}

type VerifyInput = { accountId: string; perfil: AiProfile; buscas: readonly unknown[]; motores: readonly unknown[]; pais: AiCountry; chave: string; confirmedCost: number };

export async function verify(input: VerifyInput, deps: VerifyDeps): Promise<VerifyResult> {
  const { accountId, perfil: profile, chave: key } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, codigo: "invalido" };
  const searches = clearSearches(input.buscas);
  const engines = clearEngines(input.motores);
  if (!searches.length) return { ok: false, codigo: "sem_buscas" };
  if (!engines.length) return { ok: false, codigo: "sem_motor" };

  const run = `${profile.id}:${key}`;
  const reference: AiReference = `visao-ia:${run}`;
  const storedItems = await deps.alreadyRan(accountId, run);
  if (storedItems > 0) return { ok: true, checked: storedItems, failed: 0, cited: 0, charged: 0, repeated: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const groups = priceGroups(searches.length, engines);
  const cost = groupsCost(groups);
  if (input.confirmedCost !== cost) return { ok: false, codigo: "confirmar", cost };
  return chargedGroups(
    { accountId, groups, reference },
    deps,
    (balance): VerifyResult => ({ ok: false, codigo: "saldo", balance, cost }),
    (paid) => askAndStore({ ...input, run, searches, engines }, paid, deps),
  );
}

async function askAndStore(
  { accountId, perfil: profile, pais: country, run, searches, engines }: VerifyInput & { run: string; searches: readonly string[]; engines: readonly MotorIa[] },
  paid: readonly PaidGroup[],
  deps: VerifyDeps,
): Promise<VerifyResult> {
  const now = deps.agora();
  const known = deps.known ? await deps.known(accountId, profile.id).catch(() => []) : [];
  const pairs = searches.flatMap((search) => engines.map((engine) => ({ search, engine })));
  const rows = await Promise.all(
    pairs.map(async ({ search, engine }): Promise<StoredRow> => {
      const base = { accountId, profileId: profile.id, run, search, engine, country, checkedAt: now, credits: 0 };
      let r: Awaited<ReturnType<AiCall>>;
      try {
        r = await deps.chamar(aiRequest(engine, search, country, { city: profile.city ?? null }), engine);
      } catch (e) {
        return { ...base, ok: false, reading: null, error: e instanceof Error ? e.message.slice(0, 200) : "falha", costMicroUsd: 0 };
      }
      const status = firstTaskStatus(r.corpo);
      const read = r.ok && (status === null || status === 20000) ? readResponse(engine, r.corpo, profile) : null;
      if (!read) {
        const error = r.erro ?? (status !== null && status !== 20000 ? `tarefa ${status}` : "sem resultado");
        return { ...base, ok: false, reading: null, error: error.slice(0, 200), costMicroUsd: r.costMicroUsd };
      }
      return { ...base, ok: true, reading: withAnalysis(read, profile.name, known), error: null, costMicroUsd: r.costMicroUsd };
    }),
  );

  const failed = rows.filter((l) => !l.ok).length;
  const settled = await settlePieces(
    paid,
    rows.map((row) => ({ item: ENGINE_PRICE_ITEM[row.engine], ok: row.ok })),
  );
  rows.forEach((row, index) => (row.credits = settled.shares[index] ?? 0));

  try {
    await deps.gravar(rows);
  } catch {
    await refundKept(settled);
    return { ok: false, codigo: "api" };
  }
  if (failed === rows.length) return { ok: false, codigo: "api" };
  return { ok: true, checked: rows.length - failed, failed, cited: rows.filter((l) => l.reading?.cited).length, charged: keptTotal(settled), repeated: false };
}
