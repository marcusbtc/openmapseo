export type VisualState = "ok" | "parcial" | "falta" | "desconhecido";

export const STATE_ATTR: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };

export type Count = Record<VisualState, number>;

export function count(states: readonly VisualState[]): Count {
  const total: Count = { ok: 0, parcial: 0, falta: 0, desconhecido: 0 };
  for (const state of states) total[state] += 1;
  return total;
}

export function sum(c: Count): number {
  return c.ok + c.parcial + c.falta + c.desconhecido;
}
