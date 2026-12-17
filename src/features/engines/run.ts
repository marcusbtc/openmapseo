import "server-only";

import type { Target } from "@/features/extension/target";

import { advance, start, type Status } from "./flow";
import { ehMotor, engineCost, targetMatches } from "./prices";
import { dataForSeoCredentials, storeDeps } from "./store";

export type EngineStart =
  | { ok: true; id: string; status: Status; charged: number; doCache: boolean }
  | { ok: false; codigo: "alvo" | "confirmar" | "saldo" | "config"; custo: number; saldo?: number };

export async function startAccountEngine(accountId: string, motor: string, target: Target | null, key: string, confirmedCost: number): Promise<EngineStart> {
  if (!ehMotor(motor)) return { ok: false, codigo: "alvo", custo: 0 };
  if (!dataForSeoCredentials()) return { ok: false, codigo: "config", custo: 0 };
  const r = await start({ accountId, motor, alvo: target, chave: key, confirmedCost }, storeDeps(accountId));
  if (!r.ok) return r.codigo === "saldo" ? { ok: false, codigo: "saldo", custo: r.custo, saldo: r.saldo } : { ok: false, codigo: r.codigo, custo: r.custo };
  return { ok: true, id: r.registro.id, status: r.registro.status, charged: r.charged, doCache: r.doCache };
}

export function quotedEngineCost(motor: string, target: Target | null): number {
  return ehMotor(motor) && targetMatches(motor, target) ? engineCost(motor, target) : 0;
}

export async function advanceAccountEngine(accountId: string, id: string) {
  return advance(accountId, id, storeDeps(accountId));
}
