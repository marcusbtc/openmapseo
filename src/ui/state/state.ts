export type VisualState = "ok" | "parcial" | "falta" | "desconhecido";

export const STATE_ATTR: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };

export type Count = Record<VisualState, number>;

const VISUAL_ORDER: Record<VisualState, number> = { falta: 0, parcial: 1, desconhecido: 2, ok: 3 };

export function count(states: readonly VisualState[]): Count {
  const total: Count = { ok: 0, parcial: 0, falta: 0, desconhecido: 0 };
  for (const state of states) total[state] += 1;
  return total;
}

export function sum(c: Count): number {
  return c.ok + c.parcial + c.falta + c.desconhecido;
}

export function sortByState<T>(items: readonly T[], stateOf: (item: T) => VisualState): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => VISUAL_ORDER[stateOf(a.item)] - VISUAL_ORDER[stateOf(b.item)] || a.index - b.index)
    .map(({ item }) => item);
}
