import type { InboxState } from "./inbox/inbox";
import type { PhaseKind, Review, State } from "./machine";

type Phase = Review["fase"];

export type StoredStage = {
  reviewName: string;
  state: string;
  draft: string | null;
  draftCredits: number;
  googleReply: string | null;
  publishedAt: Date | null;
};

const PHASE_RANK: Record<PhaseKind, number> = { sem_rascunho: 0, aguardando: 1, aprovada: 2, publicada: 3 };

const ROW_RANK: Record<InboxState, number> = { none: 0, drafting: 0, awaiting: 1, approved: 2, publishing: 2, failed: 2, published: 3 };

export const IN_FLIGHT: readonly InboxState[] = ["drafting", "publishing"];

export function rowRank(state: string): number {
  return ROW_RANK[state as InboxState] ?? 0;
}

export function isInFlight(state: string): boolean {
  return (IN_FLIGHT as readonly string[]).includes(state);
}

function storedPhase(review: Review, row: StoredStage): Phase | null {
  const origin = review.fase.tipo === "sem_rascunho" ? "nossa" : review.fase.origem;
  const credits: 0 | 1 = row.draftCredits > 0 ? 1 : 0;
  if (row.state === "none") return { tipo: "sem_rascunho" };
  if (row.state === "awaiting") return row.draft ? { tipo: "aguardando", texto: row.draft, creditos: credits, origem: origin } : null;
  if (row.state === "approved" || row.state === "failed" || row.state === "publishing") return row.draft ? { tipo: "aprovada", texto: row.draft, creditos: credits, origem: origin } : null;
  if (row.state !== "published") return null;
  const text = row.googleReply ?? row.draft;
  if (!text) return null;
  const at = row.publishedAt?.toISOString() ?? (review.fase.tipo === "publicada" ? review.fase.em : new Date(0).toISOString());
  return { tipo: "publicada", texto: text, creditos: credits, origem: origin, em: at };
}

function withText(phase: Phase, text: string): Phase {
  if (phase.tipo === "sem_rascunho" || phase.texto === text) return phase;
  return { ...phase, texto: text };
}

export function mergedReview(review: Review, row: StoredStage | undefined): Review {
  if (!row || isInFlight(row.state)) return review;
  const stored = storedPhase(review, row);
  if (!stored) return review;
  const mine = PHASE_RANK[review.fase.tipo];
  const theirs = PHASE_RANK[stored.tipo];
  if (theirs > mine) return { ...review, fase: stored, respostaGoogle: stored.tipo === "publicada" ? stored.texto : review.respostaGoogle };
  if (theirs === mine && stored.tipo !== "sem_rascunho") return { ...review, fase: withText(review.fase, stored.texto) };
  return review;
}

export function mergeStages(state: State, rows: readonly StoredStage[]): State {
  if (!rows.length) return state;
  const byName = new Map(rows.map((row) => [row.reviewName, row]));
  return { ...state, avaliacoes: state.avaliacoes.map((review) => mergedReview(review, byName.get(review.id))) };
}

export function changedPhases(before: State, after: State): Review[] {
  const previous = new Map(before.avaliacoes.map((review) => [review.id, JSON.stringify(review.fase)]));
  return after.avaliacoes.filter((review) => {
    const was = previous.get(review.id);
    return was !== undefined && was !== JSON.stringify(review.fase);
  });
}

const DRAFT_PHASES: readonly PhaseKind[] = ["aguardando", "aprovada"];

export function withoutDrafts(state: State, names: ReadonlySet<string>): { state: State; changed: number } {
  let changed = 0;
  const reviews = state.avaliacoes.map((review) => {
    if (!names.has(review.id) || !DRAFT_PHASES.includes(review.fase.tipo)) return review;
    changed += 1;
    return { ...review, fase: { tipo: "sem_rascunho" } as const };
  });
  return { state: { ...state, avaliacoes: reviews }, changed };
}
