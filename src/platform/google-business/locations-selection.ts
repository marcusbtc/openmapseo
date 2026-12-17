export type ListedLocation = {
  id: string;
  contaGoogle: string;
  contaNome: string;
  contaTipo: string;
  title: string;
  endereco: string | null;
  city: string | null;
  category: string | null;
  verificada: boolean | null;
  fechada: boolean;
  selecionada: boolean;
};

export type AccountGroup<T extends ListedLocation = ListedLocation> = { id: string; nome: string; tipo: string; locais: T[] };

export function normalize(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function matchesSearch(l: ListedLocation, search: string): boolean {
  const q = normalize(search);
  if (!q) return true;
  const target = normalize([l.title, l.endereco, l.city, l.category, l.contaNome].filter(Boolean).join(" "));
  return q.split(/\s+/).every((part) => target.includes(part));
}

const KIND_ORDER: Record<string, number> = { PERSONAL: 0, ORGANIZATION: 1, LOCATION_GROUP: 2, USER_GROUP: 3 };

export function groupByAccount<T extends ListedLocation>(locations: readonly T[]): AccountGroup<T>[] {
  const map = new Map<string, AccountGroup<T>>();
  for (const l of locations) {
    const g = map.get(l.contaGoogle) ?? { id: l.contaGoogle, nome: l.contaNome, tipo: l.contaTipo, locais: [] };
    g.locais.push(l);
    map.set(l.contaGoogle, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, locais: [...g.locais].sort((a, b) => a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" })) }))
    .sort((a, b) => (KIND_ORDER[a.tipo] ?? 9) - (KIND_ORDER[b.tipo] ?? 9) || a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
}

export function choosePrimary(activeItems: ReadonlyArray<{ id: string; favorite: boolean }>): string | null {
  return activeItems.find((p) => p.favorite)?.id ?? activeItems[0]?.id ?? null;
}
