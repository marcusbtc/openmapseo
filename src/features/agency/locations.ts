import { APP_TIME_ZONE, isoInZone } from "@/platform/i18n/dates";

export type LocationState = "sem_leitura" | "ruim" | "atencao" | "ok";

export type LocationRow = {
  id: string;
  nome: string;
  cidade: string | null;
  categoria: string | null;
  grupo: string | null;
  principal: boolean;
  rating: number | null;
  reviewCount: number | null;
  saude: number | null;
  prontos: number | null;
  total: number | null;
  lidaEm: Date | null;
  state: LocationState;
  owners: string[];
};

export const ORDERS = ["precisa", "nome", "cidade", "saude", "nota", "avaliacoes", "leitura"] as const;
export type LocationsOrder = (typeof ORDERS)[number];

export type LocationsFilter = { q: string; state: LocationState | null; city: string | null; group: string | null; order: LocationsOrder; page: number };

const STATES: readonly LocationState[] = ["sem_leitura", "ruim", "atencao", "ok"];
const PER_PAGE = 50;

const firstValue = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

export function readFilter(sp: Record<string, string | string[] | undefined>): LocationsFilter {
  const state = firstValue(sp.estado);
  const order = firstValue(sp.ordem);
  const page = Number.parseInt(firstValue(sp.pagina), 10);
  return {
    q: firstValue(sp.q).slice(0, 100),
    state: (STATES as readonly string[]).includes(state) ? (state as LocationState) : null,
    city: firstValue(sp.cidade).slice(0, 100) || null,
    group: firstValue(sp.grupo).slice(0, 200) || null,
    order: (ORDERS as readonly string[]).includes(order) ? (order as LocationsOrder) : "precisa",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

const normal = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function filterLocations(rows: readonly LocationRow[], f: Pick<LocationsFilter, "q" | "state" | "city" | "group">): LocationRow[] {
  const term = normal(f.q.trim());
  return rows.filter(
    (l) =>
      (!term || normal([l.nome, l.cidade, l.categoria, l.grupo].filter(Boolean).join(" ")).includes(term)) &&
      (!f.state || l.state === f.state) &&
      (!f.city || l.cidade === f.city) &&
      (!f.group || l.grupo === f.group),
  );
}

const WEIGHT: Record<LocationState, number> = { ruim: 0, sem_leitura: 1, atencao: 2, ok: 3 };
const desc = (a: number | null, b: number | null) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : b - a);

export function sortLocations(rows: readonly LocationRow[], order: LocationsOrder, locale: string): LocationRow[] {
  const name = (a: LocationRow, b: LocationRow) => a.nome.localeCompare(b.nome, locale);
  const list = [...rows];
  switch (order) {
    case "nome":
      return list.sort(name);
    case "cidade":
      return list.sort((a, b) => (a.cidade ?? "￿").localeCompare(b.cidade ?? "￿", locale) || name(a, b));
    case "saude":
      return list.sort((a, b) => desc(a.saude, b.saude) || name(a, b));
    case "nota":
      return list.sort((a, b) => desc(a.rating, b.rating) || name(a, b));
    case "avaliacoes":
      return list.sort((a, b) => desc(a.reviewCount, b.reviewCount) || name(a, b));
    case "leitura":
      return list.sort((a, b) => desc(a.lidaEm?.getTime() ?? null, b.lidaEm?.getTime() ?? null) || name(a, b));
    default:
      return list.sort((a, b) => WEIGHT[a.state] - WEIGHT[b.state] || (a.saude ?? 0) - (b.saude ?? 0) || name(a, b));
  }
}

export type LocationsSummary = {
  total: number;
  byState: Record<LocationState, number>;
  averageHealth: number | null;
  readCount: number;
  averageRating: number | null;
  reviews: number;
};

export function summarizeLocations(rows: readonly LocationRow[]): LocationsSummary {
  const byState: Record<LocationState, number> = { sem_leitura: 0, ruim: 0, atencao: 0, ok: 0 };
  for (const l of rows) byState[l.state] += 1;
  const readItems = rows.filter((l) => l.saude !== null);
  const withRating = rows.filter((l) => l.rating !== null);
  const weights = withRating.map((l) => Math.max(1, l.reviewCount ?? 0));
  const weightSum = weights.reduce((s, p) => s + p, 0);
  return {
    total: rows.length,
    byState,
    averageHealth: readItems.length ? Math.round(readItems.reduce((s, l) => s + (l.saude ?? 0), 0) / readItems.length) : null,
    readCount: readItems.length,
    averageRating: withRating.length ? Math.round((withRating.reduce((s, l, i) => s + (l.rating ?? 0) * weights[i], 0) / weightSum) * 10) / 10 : null,
    reviews: rows.reduce((s, l) => s + (l.reviewCount ?? 0), 0),
  };
}

export function options(rows: readonly LocationRow[], field: "cidade" | "grupo", locale: string): string[] {
  return [...new Set(rows.map((l) => l[field]).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, locale));
}

export function paginate<T>(rows: readonly T[], page: number, by = PER_PAGE): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / by));
  const current = Math.min(Math.max(1, page), pages);
  return { items: rows.slice((current - 1) * by, current * by), page: current, pages };
}

export function locationsLink(f: LocationsFilter, changes: Partial<LocationsFilter>): string {
  const n = { ...f, ...changes, page: changes.page ?? 1 };
  const q = new URLSearchParams();
  if (n.q) q.set("q", n.q);
  if (n.state) q.set("estado", n.state);
  if (n.city) q.set("cidade", n.city);
  if (n.group) q.set("grupo", n.group);
  if (n.order !== "precisa") q.set("ordem", n.order);
  if (n.page > 1) q.set("pagina", String(n.page));
  const s = q.toString();
  return s ? `/app/locations?${s}` : "/app/locations";
}

const CSV_COLUMNS = ["colLocation", "colCity", "colCategory", "colGroup", "colStatus", "colHealth", "colRating", "colReviews", "csvRead", "colTeam"] as const;

export function locationsCsvHeader(t: (key: string, values?: Record<string, string>) => string): string[] {
  return CSV_COLUMNS.map((key) => (key === "csvRead" ? t(key, { zone: APP_TIME_ZONE }) : t(key)));
}

export function locationsCsv(rows: readonly LocationRow[], header: readonly string[], stateLabel: (e: LocationState) => string = (e) => e): string {
  const field = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const body = rows.map((l) =>
    [l.nome, l.cidade, l.categoria, l.grupo, stateLabel(l.state), l.saude, l.rating, l.reviewCount, l.lidaEm ? isoInZone(l.lidaEm) : null, l.owners.join("; ")].map(field).join(","),
  );
  return [header.map(field).join(","), ...body].join("\n") + "\n";
}
