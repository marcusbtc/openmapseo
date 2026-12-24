import { auditProfile, parseProfile } from "@/features/health/health";
import type { Readings } from "@/features/pre-analysis/types";
import type { ProfileReadings, Recommendation } from "@/features/recommendations/model";

export const PROPOSAL_LANGUAGES = ["en", "pt-BR", "es"] as const;
export type ProposalLanguage = (typeof PROPOSAL_LANGUAGES)[number];

export function isProposalLanguage(value: unknown): value is ProposalLanguage {
  return typeof value === "string" && (PROPOSAL_LANGUAGES as readonly string[]).includes(value);
}

export const OFFER_LIMITS = { planName: 80, price: 40, period: 40, includes: 140, notes: 600, validUntil: 40, prospectName: 120 } as const;
export const INCLUDES_MAX = 12;
const GAPS_MAX = 6;
const ACTIONS_MAX = 5;
const RIVALS_MAX = 3;
const GRIDS_MAX = 3;

export type ProposalOffer = { planName: string; price: string; period: string; includes: string[]; notes: string; validUntil: string };

export type Gap = { item: string; state: "falta" | "parcial"; pointsLost: number };

export type ProposalFindings = {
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

export type PreAnalysisData = {
  version: 1;
  listing: Readings["ficha"];
  reading?: Omit<Readings, "ficha">;
  answeredPct: number | null;
  competitors: Array<{ name: string; rank: number; rating: number | null }>;
};

export type OfferError = keyof typeof OFFER_LIMITS | "includes_many";

const line = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export function readOffer(raw: unknown): { ok: true; offer: ProposalOffer } | { ok: false; error: OfferError } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const notes = typeof r.notes === "string" ? r.notes.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";
  const includesRaw = Array.isArray(r.includes) ? r.includes : typeof r.includes === "string" ? r.includes.split("\n") : [];
  const includes = includesRaw.map(line).filter(Boolean);
  const offer: ProposalOffer = { planName: line(r.planName), price: line(r.price), period: line(r.period), includes, notes, validUntil: line(r.validUntil) };
  for (const field of ["planName", "price", "period", "notes", "validUntil"] as const) {
    if ([...offer[field]].length > OFFER_LIMITS[field]) return { ok: false, error: field };
  }
  if (includes.length > INCLUDES_MAX) return { ok: false, error: "includes_many" };
  if (includes.some((item) => [...item].length > OFFER_LIMITS.includes)) return { ok: false, error: "includes" };
  return { ok: true, offer };
}

export function readProspectName(raw: unknown, fallback: string): { ok: true; name: string } | { ok: false } {
  const name = line(raw) || fallback;
  return name && [...name].length <= OFFER_LIMITS.prospectName ? { ok: true, name } : { ok: false };
}

function gapsOf(items: ReadonlyArray<{ id?: string; item?: string; estado?: string; state?: string; pointsLost: number }>): Gap[] {
  return items
    .map((i) => ({ item: String(i.item ?? i.id), state: (i.state ?? i.estado) as string, pointsLost: i.pointsLost }))
    .filter((g): g is Gap => g.state === "falta" || g.state === "parcial")
    .sort((a, b) => b.pointsLost - a.pointsLost)
    .slice(0, GAPS_MAX);
}

export function snapshotFromPreAnalysis(readings: Readings): PreAnalysisData {
  const reviews = readings.avaliacoes ?? [];
  const { ficha, ...reading } = readings;
  return {
    version: 1,
    listing: ficha,
    reading,
    answeredPct: reviews.length ? Math.round((reviews.filter((r) => r.respondida).length / reviews.length) * 100) : null,
    competitors: (readings.concorrentes ?? []).slice(0, 10).map((c) => ({ name: c.nome, rank: c.posicao, rating: c.nota })),
  };
}

export function readSnapshot(json: string): PreAnalysisData | null {
  try {
    const value = JSON.parse(json) as PreAnalysisData;
    return value && value.version === 1 && typeof value.listing?.nome === "string" ? value : null;
  } catch {
    return null;
  }
}

function cityOf(address: string | null): string | null {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2].replace(/\s*-\s*[A-Z]{2}$/, "").replace(/^\d{5}-?\d{3}\s*/, "") || null : null;
}

export function findingsFromPreAnalysis(data: PreAnalysisData, placeId: string, readAt: Date): ProposalFindings {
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
    health: audit ? { score: audit.nota, gaps: gapsOf(audit.items) } : null,
    grids: [],
    reviews: { rating: l.nota, count: l.totalAvaliacoes, answeredPct: data.answeredPct },
    competitors: data.competitors
      .filter((c) => c.name.trim().toLowerCase() !== l.nome.trim().toLowerCase())
      .slice(0, RIVALS_MAX)
      .map((c) => ({ name: c.name, rating: c.rating, reviewCount: null })),
    actions: [],
  };
}

export function findingsFromReadings(r: ProfileReadings, actions: readonly Recommendation[]): ProposalFindings {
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

export function withoutOpenItems(f: ProposalFindings): ProposalFindings {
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

export function firstSteps(f: ProposalFindings): PlanLine[] {
  const steps: PlanLine[] = (f.health?.gaps ?? []).slice(0, 3).map((g) => ({ key: `fix.${g.item}` }));
  if (f.reviews?.answeredPct !== null && f.reviews?.answeredPct !== undefined && f.reviews.answeredPct < REPLY_TARGET) steps.push({ key: "reply", values: { pct: f.reviews.answeredPct } });
  const weakest = [...f.grids].sort((a, b) => a.solv - b.solv)[0];
  if (weakest && weakest.solv < SOLV_TARGET) steps.push({ key: "grid", values: { keyword: weakest.keyword, solv: weakest.solv } });
  const leader = f.competitors.find((c) => c.rating !== null && f.reviews?.rating !== null && f.reviews?.rating !== undefined && c.rating > f.reviews.rating);
  if (leader) steps.push({ key: "reviews", values: { name: leader.name } });
  steps.push({ key: "posts" });
  return steps.slice(0, ACTIONS_MAX);
}

export function readFindings(json: string): ProposalFindings | null {
  try {
    const value = JSON.parse(json) as ProposalFindings;
    return value && typeof value.business?.name === "string" && Array.isArray(value.grids) ? value : null;
  } catch {
    return null;
  }
}

export function storedOffer(json: string): ProposalOffer {
  const read = readOffer((() => {
    try {
      return JSON.parse(json) as unknown;
    } catch {
      return {};
    }
  })());
  return read.ok ? read.offer : { planName: "", price: "", period: "", includes: [], notes: "", validUntil: "" };
}
