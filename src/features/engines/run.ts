import "server-only";

import type { Target } from "@/features/extension/target";

import { advance, start, type Status } from "./flow";
import { isEngine, engineCost, targetMatches } from "./prices";
import { dataForSeoCredentials, storeDeps } from "./store";

export type EngineStart =
  | { ok: true; id: string; status: Status; charged: number; doCache: boolean }
  | { ok: false; codigo: "alvo" | "confirmar" | "saldo" | "config"; custo: number; saldo?: number };

export async function startAccountEngine(accountId: string, engine: string, target: Target | null, key: string, confirmedCost: number): Promise<EngineStart> {
  if (!isEngine(engine)) return { ok: false, codigo: "alvo", custo: 0 };
  if (!dataForSeoCredentials()) return { ok: false, codigo: "config", custo: 0 };
  const r = await start({ accountId, motor: engine, alvo: target, chave: key, confirmedCost }, storeDeps(accountId));
  if (!r.ok) return r.code === "saldo" ? { ok: false, codigo: "saldo", custo: r.cost, saldo: r.balance } : { ok: false, codigo: r.code, custo: r.cost };
  return { ok: true, id: r.registro.id, status: r.registro.status, charged: r.charged, doCache: r.doCache };
}

export function quotedEngineCost(engine: string, target: Target | null): number {
  return isEngine(engine) && targetMatches(engine, target) ? engineCost(engine, target) : 0;
}

export async function advanceAccountEngine(accountId: string, id: string) {
  return advance(accountId, id, storeDeps(accountId));
}
