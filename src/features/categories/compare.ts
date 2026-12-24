import type { CategoriesResult } from "@/features/engines/analyses";
import type { Competitor } from "@/features/grid/scan";

export type CategoryRole = "primary" | "additional";

export type OwnCategory = { label: string; names: string[]; role: CategoryRole };

export type OwnCategories = { list: OwnCategory[]; allLanguages: boolean; additionalRead: boolean };

export type SavedCategories = { principal: string; extras: readonly string[] } | null;

export type RowState = CategoryRole | "missing" | "unknown";

export type TopBusiness = { name: string; category: string | null; points: number };

export type CategoryRow = { category: string; businesses: number; points: number; state: RowState; suggested: boolean };

type Leader = { leader: string; leaderPoints: number };

export type Verdict = { kind: "empty" } | { kind: "all" } | { kind: "ahead" } | ({ kind: "add" | "have"; category: string } & Leader) | ({ kind: "unclear" } & Leader);

export type Comparison = { own: number; total: number; businesses: TopBusiness[]; rows: CategoryRow[]; verdict: Verdict };

export type GridSource = { pontos: ReadonlyArray<{ rank: number | null }>; concorrentes: readonly Competitor[] };

const TOP = 3;
const ROWS_SHOWN = 8;
const COMMON_SHARE = 0.3;

const inTop = (rank: number | null) => rank !== null && rank >= 1 && rank <= TOP;

export function sameName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function storedCategories(saved: SavedCategories, managed: boolean): OwnCategories {
  const entry = (label: string, role: CategoryRole): OwnCategory => ({ label, names: [label], role });
  return { list: saved ? [entry(saved.principal, "primary"), ...saved.extras.map((label) => entry(label, "additional"))] : [], allLanguages: false, additionalRead: !managed || Boolean(saved?.extras.length) };
}

function ownMatch(own: OwnCategories, name: string): OwnCategory | null {
  const wanted = sameName(name);
  return own.list.find((c) => c.names.some((n) => sameName(n) === wanted)) ?? null;
}

function stateReader(own: OwnCategories, namesRead: readonly string[]): (name: string) => { label: string; state: RowState } {
  const comparable = own.additionalRead && (own.allLanguages || namesRead.some((name) => ownMatch(own, name)));
  return (name) => {
    const match = ownMatch(own, name);
    if (match) return { label: match.label, state: match.role };
    return { label: name, state: comparable ? "missing" : "unknown" };
  };
}

type Ranked = TopBusiness & { places: number[]; rankSum: number };

function topBusinesses(source: GridSource): Ranked[] {
  return source.concorrentes
    .map((c) => {
      const places = c.ranks.flatMap((rank, i) => (inTop(rank) ? [i] : []));
      return { name: c.name, category: c.category?.trim() || null, points: places.length, places, rankSum: places.reduce((sum, i) => sum + (c.ranks[i] ?? 0), 0) };
    })
    .filter((b) => b.points > 0)
    .sort((a, b) => b.points - a.points || a.rankSum - b.rankSum || a.name.localeCompare(b.name));
}

function verdictOf(own: number, total: number, leader: Ranked | undefined, read: ReturnType<typeof stateReader>): Verdict {
  if (!own && !leader) return { kind: "empty" };
  if (own === total) return { kind: "all" };
  if (!leader || own >= leader.points) return { kind: "ahead" };
  const about = { leader: leader.name, leaderPoints: leader.points };
  if (!leader.category) return { kind: "unclear", ...about };
  const { label, state } = read(leader.category);
  if (state === "unknown") return { kind: "unclear", ...about };
  return { kind: state === "missing" ? "add" : "have", ...about, category: label };
}

export function compareCategories(source: GridSource, own: OwnCategories): Comparison {
  const total = source.pontos.length;
  const ownPoints = source.pontos.filter((p) => inTop(p.rank)).length;
  const businesses = topBusinesses(source);
  const read = stateReader(own, businesses.flatMap((b) => (b.category ? [b.category] : [])));
  const verdict = verdictOf(ownPoints, total, businesses[0], read);

  const groups = new Map<string, { label: string; state: RowState; businesses: number; places: Set<number> }>();
  for (const b of businesses) {
    if (!b.category) continue;
    const { label, state } = read(b.category);
    const key = sameName(label);
    const group = groups.get(key) ?? { label, state, businesses: 0, places: new Set<number>() };
    group.businesses += 1;
    for (const place of b.places) group.places.add(place);
    groups.set(key, group);
  }
  const rows = [...groups.values()]
    .map((g) => ({ category: g.label, businesses: g.businesses, points: g.places.size, state: g.state, suggested: verdict.kind === "add" && g.label === verdict.category }))
    .sort((a, b) => b.points - a.points || b.businesses - a.businesses || a.category.localeCompare(b.category))
    .filter((row, i) => i < ROWS_SHOWN || row.suggested);

  return { own: ownPoints, total, businesses: businesses.map(({ name, category, points }) => ({ name, category, points })), rows, verdict };
}

export type AnalysisRow = { category: string; businesses: number; state: RowState; suggested: boolean };

export function analysisRows(result: Pick<CategoriesResult, "counts" | "total">, own: OwnCategories): AnalysisRow[] {
  const read = stateReader(own, result.counts.map((c) => c.categoria));
  return result.counts.map((c) => {
    const { label, state } = read(c.categoria);
    return { category: label, businesses: c.total, state, suggested: state === "missing" && result.total > 0 && c.total / result.total >= COMMON_SHARE };
  });
}
