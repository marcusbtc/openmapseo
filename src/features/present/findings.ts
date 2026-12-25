import { auditProfile, parseProfile } from "@/features/health/health";
import type { PreAnalysisData } from "@/features/pre-analysis/snapshot";
import type { ProfileReadings, Recommendation } from "@/features/recommendations/model";

const PRESENT_LANGUAGES = ["en", "pt-BR", "es"] as const;
export type PresentLanguage = (typeof PRESENT_LANGUAGES)[number];

export function isPresentLanguage(value: unknown): value is PresentLanguage {
  return typeof value === "string" && (PRESENT_LANGUAGES as readonly string[]).includes(value);
}

const GAPS_MAX = 6;
const ACTIONS_MAX = 5;
const RIVALS_MAX = 3;
const GRIDS_MAX = 3;

export type Gap = { item: string; state: "falta" | "parcial"; pointsLost: number };

export type Findings = {
  business: { name: string; city: string | null; category: string | null };
  source: "profile" | "pre_analysis";
  readAt: string | null;
  health: { score: number; gaps: Gap[] } | null;
  grids: Array<{ keyword: string; arp: number | null; solv: number }>;
  reviews: { rating: number | null; count: number | null; answeredPct: number | null } | null;
  competitors: Array<{ name: string; rating: number | null; reviewCount: number | null }>;
  actions: Array<{ title: string; detail: string }>;
  hidden?: { openItems: boolean };
};

function gapsOf(items: ReadonlyArray<{ id?: string; item?: string; estado?: string; state?: string; pointsLost: number }>): Gap[] {
  return items
    .map((i) => ({ item: String(i.item ?? i.id), state: (i.state ?? i.estado) as string, pointsLost: i.pointsLost }))
    .filter((g): g is Gap => g.state === "falta" || g.state === "parcial")
    .sort((a, b) => b.pointsLost - a.pointsLost)
    .slice(0, GAPS_MAX);
}

function cityOf(address: string | null): string | null {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2].replace(/\s*-\s*[A-Z]{2}$/, "").replace(/^\d{5}-?\d{3}\s*/, "") || null : null;
}

export function findingsFromPreAnalysis(data: PreAnalysisData, placeId: string, readAt: Date): Findings {
  const l = data.listing;
  const parsed = parseProfile({
    placeId,
    name: l.nome,
    claimed: l.reivindicado,
    primaryCategory: l.categoria,
    additionalCategories: [],
    description: l.descricao,
    phone: l.telefone,
    site: l.site,
    daysWithHours: Math.min(7, (l.horario ?? []).filter((d) => d.bands.length > 0).length),
    fullAddress: Boolean(l.endereco),
    photoCount: Math.max(0, Math.trunc(l.totalFotos)),
    hasCover: l.totalFotos > 0,
    googleRating: l.nota,
    reviewCount: Math.max(0, Math.trunc(l.totalAvaliacoes)),
    attributes: l.atributos,
    services: l.servicos,
  });
  const audit = parsed.ok ? auditProfile(parsed.profile) : null;
  return {
    business: { name: l.nome, city: cityOf(l.endereco), category: l.categoria },
    source: "pre_analysis",
    readAt: readAt.toISOString(),
    health: audit ? { score: audit.score, gaps: gapsOf(audit.items) } : null,
    grids: [],
    reviews: { rating: l.nota, count: l.totalAvaliacoes, answeredPct: data.answeredPct },
    competitors: data.competitors
      .filter((c) => c.name.trim().toLowerCase() !== l.nome.trim().toLowerCase())
      .slice(0, RIVALS_MAX)
      .map((c) => ({ name: c.name, rating: c.rating, reviewCount: null })),
    actions: [],
  };
}

export function findingsFromReadings(r: ProfileReadings, actions: readonly Recommendation[]): Findings {
  return {
    business: { name: r.profile.name, city: r.profile.city, category: r.profile.category },
    source: "profile",
    readAt: r.health?.readAt ?? r.grids[0]?.readAt ?? null,
    health: r.health ? { score: r.health.score, gaps: gapsOf(r.health.gaps) } : null,
    grids: r.grids.slice(0, GRIDS_MAX).map((g) => ({ keyword: g.keyword, arp: g.arp, solv: g.solv })),
    reviews: r.reviews ? { rating: r.reviews.rating, count: r.reviews.count, answeredPct: r.reviews.answeredPct } : null,
    competitors: (r.competitors?.top ?? []).slice(0, RIVALS_MAX).map((c) => ({ name: c.name, rating: c.rating, reviewCount: c.reviewCount })),
    actions: actions.slice(0, ACTIONS_MAX).map(({ title, detail }) => ({ title, detail })),
  };
}

export function withoutOpenItems(f: Findings): Findings {
  const openItems = (f.health?.gaps.length ?? 0) > 0 || f.actions.length > 0;
  return {
    ...f,
    health: f.health ? { ...f.health, gaps: [] } : null,
    reviews: f.reviews ? { ...f.reviews, answeredPct: null } : null,
    actions: [],
    hidden: { openItems },
  };
}

export type PlanLine = { key: string; values?: Record<string, string | number> };

const REPLY_TARGET = 90;
const SOLV_TARGET = 50;

export function firstSteps(f: Findings): PlanLine[] {
  const steps: PlanLine[] = (f.health?.gaps ?? []).slice(0, 3).map((g) => ({ key: `fix.${g.item}` }));
  if (f.reviews?.answeredPct !== null && f.reviews?.answeredPct !== undefined && f.reviews.answeredPct < REPLY_TARGET) steps.push({ key: "reply", values: { pct: f.reviews.answeredPct } });
  const weakest = [...f.grids].sort((a, b) => a.solv - b.solv)[0];
  if (weakest && weakest.solv < SOLV_TARGET) steps.push({ key: "grid", values: { keyword: weakest.keyword, solv: weakest.solv } });
  const leader = f.competitors.find((c) => c.rating !== null && f.reviews?.rating !== null && f.reviews?.rating !== undefined && c.rating > f.reviews.rating);
  if (leader) steps.push({ key: "reviews", values: { name: leader.name } });
  steps.push({ key: "posts" });
  return steps.slice(0, ACTIONS_MAX);
}
