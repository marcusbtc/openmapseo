import type { InboxState } from "./inbox";
import type { Review } from "../machine";

const REVIEW_NAME = /^(accounts\/[\w-]+\/locations\/[\w-]+)\/reviews\/[\w-]+$/;

export function reviewLocation(name: string): string | null {
  return REVIEW_NAME.exec(name)?.[1] ?? null;
}

export const storedReviewText = (text: string) => text.slice(0, 4000);

export type SeedRow = {
  reviewName: string;
  location: string;
  author: string;
  stars: number;
  text: string;
  reviewedAt: Date;
  googleReply: string | null;
  state: InboxState;
  draft: string | null;
  draftCredits: number;
  publishedAt: Date | null;
};

export type StageFields = Pick<SeedRow, "state" | "draft" | "draftCredits" | "publishedAt" | "googleReply">;

export function stageFields(review: Review): StageFields {
  const phase = review.fase;
  switch (phase.tipo) {
    case "sem_rascunho":
      return { state: "none", draft: null, draftCredits: 0, publishedAt: null, googleReply: review.respostaGoogle };
    case "aguardando":
      return { state: "awaiting", draft: phase.texto, draftCredits: phase.creditos, publishedAt: null, googleReply: review.respostaGoogle };
    case "aprovada":
      return { state: "approved", draft: phase.texto, draftCredits: phase.creditos, publishedAt: null, googleReply: review.respostaGoogle };
    case "publicada": {
      const at = new Date(phase.em);
      return { state: "published", draft: phase.texto, draftCredits: phase.creditos, publishedAt: Number.isNaN(at.getTime()) ? null : at, googleReply: review.respostaGoogle ?? phase.texto };
    }
  }
}

export function seedRows(reviews: readonly Review[], locations: ReadonlySet<string>): SeedRow[] {
  return reviews.flatMap((review) => {
    const location = reviewLocation(review.id);
    const reviewedAt = new Date(review.criadaEm);
    if (!location || !locations.has(location) || Number.isNaN(reviewedAt.getTime())) return [];
    return [{ reviewName: review.id, location, author: review.autor.slice(0, 120), stars: review.estrelas, text: storedReviewText(review.texto), reviewedAt, ...stageFields(review) }];
  });
}
