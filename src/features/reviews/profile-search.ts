import type { Filter, PhaseKind, Stars } from "@/features/reviews/machine";

export type Search = Record<string, string | string[] | undefined>;

export function um(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function ratingOf(value: string | undefined): Stars | null {
  const n = Number(value);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return null;
}

function phaseOf(value: string | undefined): PhaseKind | null {
  if (value === "sem_rascunho" || value === "aguardando" || value === "aprovada" || value === "publicada") return value;
  return null;
}

export function filterOf(sp: Search): Filter {
  const rating = ratingOf(um(sp.e));
  return {
    estrelas: rating ? [rating] : null,
    fase: phaseOf(um(sp.f)),
    changeOnly: um(sp.m) === "1",
    onlyUnansweredGoogle: um(sp.s) === "1",
  };
}

export function hrefDe(sp: Search, changes: Partial<Record<"e" | "f" | "m" | "s", string | null>>): string {
  const current = {
    e: um(sp.e) ?? "",
    f: um(sp.f) ?? "",
    m: um(sp.m) ?? "",
    s: um(sp.s) ?? "",
  };
  const q = new URLSearchParams();
  for (const key of ["e", "f", "m", "s"] as const) {
    const value = key in changes ? changes[key] : current[key];
    if (value) q.set(key, value);
  }
  const text = q.toString();
  return text ? `/app/reviews?${text}` : "/app/reviews";
}
