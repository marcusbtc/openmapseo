export type ListedLocation = {
  id: string;
  googleAccount: string;
  accountName: string;
  accountType: string;
  title: string;
  address: string | null;
  city: string | null;
  category: string | null;
  verified: boolean | null;
  closed: boolean;
  selected: boolean;
};

export type AccountGroup<T extends ListedLocation = ListedLocation> = { id: string; name: string; type: string; locations: T[] };

export function normalize(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function matchesSearch(l: ListedLocation, search: string): boolean {
  const q = normalize(search);
  if (!q) return true;
  const target = normalize([l.title, l.address, l.city, l.category, l.accountName].filter(Boolean).join(" "));
  return q.split(/\s+/).every((part) => target.includes(part));
}

const KIND_ORDER: Record<string, number> = { PERSONAL: 0, ORGANIZATION: 1, LOCATION_GROUP: 2, USER_GROUP: 3 };

export function groupByAccount<T extends ListedLocation>(locations: readonly T[]): AccountGroup<T>[] {
  const map = new Map<string, AccountGroup<T>>();
  for (const l of locations) {
    const g = map.get(l.googleAccount) ?? { id: l.googleAccount, name: l.accountName, type: l.accountType, locations: [] };
    g.locations.push(l);
    map.set(l.googleAccount, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, locations: [...g.locations].sort((a, b) => a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" })) }))
    .sort((a, b) => (KIND_ORDER[a.type] ?? 9) - (KIND_ORDER[b.type] ?? 9) || a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));
}

export function choosePrimary(activeItems: ReadonlyArray<{ id: string; favorite: boolean }>): string | null {
  return activeItems.find((p) => p.favorite)?.id ?? activeItems[0]?.id ?? null;
}
