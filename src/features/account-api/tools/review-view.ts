import "server-only";

import { z } from "zod";

import { HELD_REASONS, type AutoProgress } from "@/features/reviews/auto-reply/auto-reply-model";
import type { InboxRow, InboxState } from "@/features/reviews/inbox/inbox";
import { publishableText, type PhaseKind, type Review } from "@/features/reviews/machine";
import { isGoogleReview } from "@/platform/google-business/replies-api";

import { isoDate } from "@/features/account-api/shared";

export const PHASES = { no_draft: "sem_rascunho", awaiting_approval: "aguardando", approved: "aprovada", published: "publicada" } as const satisfies Record<string, PhaseKind>;
export type PhaseName = keyof typeof PHASES;
type AnyPhase = PhaseName | "publishing" | "failed";
export const PHASE_NAMES: [AnyPhase, ...AnyPhase[]] = ["no_draft", "awaiting_approval", "approved", "published", "publishing", "failed"];
const INBOX_PHASE: Record<InboxState, AnyPhase> = { none: "no_draft", drafting: "no_draft", awaiting: "awaiting_approval", approved: "approved", publishing: "publishing", published: "published", failed: "failed" };
export const PHASE_STATES: Record<string, InboxState[]> = { no_draft: ["none", "drafting"], awaiting_approval: ["awaiting"], approved: ["approved"], published: ["published"], publishing: ["publishing"], failed: ["failed"] };
const PHASE_NAME = Object.fromEntries(Object.entries(PHASES).map(([name, kind]) => [kind, name])) as Record<PhaseKind, PhaseName>;
const SIGNAL = { nova: "new", mudou: "changed", visto: "seen" } as const;

const automaticReply = z
  .object({
    state: z.enum(["working", "published", "held"]).describe("held: left for a person."),
    text: z.string().nullable().describe("The reply as it went to Google."),
    at: isoDate.nullable().describe("When it was published or held."),
    reason: z.enum(HELD_REASONS).nullable().describe("Why it was held. text_refused: the AI text failed the checks."),
  })
  .nullable()
  .describe("What automatic replies did with this review, if anything.");

export const review = z.object({
  id: z.string(),
  author: z.string(),
  stars: z.number().describe("1 to 5."),
  text: z.string(),
  createdAt: z.string(),
  replyOnGoogle: z.string().nullable().describe("The reply that is live on Google, when there is one."),
  signal: z.enum(["new", "changed", "seen"]),
  phase: z.enum(PHASE_NAMES).describe("Where the reply draft is."),
  draft: z.string().nullable().describe("The reply text. null in phase no_draft."),
  publishedAt: z.string().nullable(),
  canPublish: z.boolean().describe("true when publish_review_reply can send the approved reply to Google."),
  profile: z.object({ id: z.string().nullable(), name: z.string() }).nullable().describe("The profile the review belongs to. Set with all_profiles; null otherwise."),
  error: z.object({ code: z.string(), text: z.string().nullable().describe("Google's own message, when Google sent one.") }).nullable().describe("Why the last publish failed, in phase failed."),
  automaticReply,
});

function automaticReplyView(auto: AutoProgress | undefined) {
  if (!auto || auto.step === "none") return null;
  return {
    state: auto.step,
    text: auto.step === "published" ? auto.text : null,
    at: auto.step === "working" ? null : auto.at.toISOString(),
    reason: auto.step === "held" ? auto.reason : null,
  };
}

export function view(item: Review, auto: AutoProgress | undefined) {
  const phase = item.fase;
  return {
    id: item.id,
    author: item.autor,
    stars: item.estrelas,
    text: item.texto,
    createdAt: item.criadaEm,
    replyOnGoogle: item.respostaGoogle,
    signal: SIGNAL[item.sinal],
    phase: PHASE_NAME[phase.tipo],
    draft: phase.tipo === "sem_rascunho" ? null : phase.texto,
    publishedAt: phase.tipo === "publicada" ? phase.em : null,
    canPublish: isGoogleReview(item.id) && publishableText(item) !== null,
    profile: null,
    error: null,
    automaticReply: automaticReplyView(auto),
  };
}

export function inboxView(row: InboxRow) {
  return {
    id: row.id,
    author: row.author,
    stars: row.stars,
    text: row.text,
    createdAt: row.reviewedAt,
    replyOnGoogle: row.googleReply,
    signal: "seen" as const,
    phase: INBOX_PHASE[row.state],
    draft: row.draft,
    publishedAt: row.publishedAt,
    canPublish: row.state === "approved" || row.state === "awaiting" || row.state === "failed",
    profile: { id: row.profileId, name: row.profileName },
    error: row.error,
    automaticReply: automaticReplyView(row.auto),
  };
}
