import { originalReviewText } from "@/platform/google-business/review-text";
import "server-only";

import { randomUUID } from "node:crypto";

import { chargedWork } from "@/features/gbp/charged-work";
import { repeatableCharge } from "@/features/gbp/credit-charge";
import { askAi } from "@/platform/ai/text";
import type { GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import { fetchGoogleReviews, replyOnGoogle } from "@/platform/google-business/replies";
import { isGoogleReview } from "@/platform/google-business/replies-api";

import { applyAccount, readAccount, type ReviewsContext } from "./account";
import { cleanDraft, draftPrompt, DRAFT_MAX_TOKENS } from "./ai-draft";
import { mirrorAccountSync } from "./inbox/inbox-store";
import { approve, ingest, markSeen, publish, publishableText, reject, requestDraft, type Result, type State } from "./machine";
import { reviewOwner } from "./review-scope";

export type DraftResult = { ok: true; text: string; charged: number } | { ok: false; codigo: "fase" | "saldo" | "ia" };

function draftTextOf(state: State, id: string): string {
  const phase = state.avaliacoes.find((a) => a.id === id)?.fase;
  return phase && phase.tipo !== "sem_rascunho" ? phase.texto : "";
}

export async function draftReply(ctx: ReviewsContext, id: string, key: string = randomUUID()): Promise<DraftResult> {
  const { ai } = ctx;
  if (!ai) {
    let ok = false;
    const state = await applyAccount(ctx.accountId, (current) => {
      const r = requestDraft(current, id, ctx.origin, ctx.writer);
      ok = r.ok;
      return r.estado;
    });
    return ok ? { ok: true, text: draftTextOf(state, id), charged: 0 } : { ok: false, codigo: "fase" };
  }
  const review = (await readAccount(ctx.accountId)).avaliacoes.find((a) => a.id === id);
  if (!review || review.fase.tipo !== "sem_rascunho") return { ok: false, codigo: "fase" };
  const charge = repeatableCharge({ accountId: ctx.accountId, item: "rascunhoIaNossa", reference: `rascunho:${id.slice(0, 80)}:${key}`, source: "real" });
  return chargedWork(charge, (): DraftResult => ({ ok: false, codigo: "saldo" }), async ({ charged }): Promise<DraftResult> => {
    const profile = await reviewOwner(ctx.accountId, id);
    const prompt = draftPrompt({ business: profile?.name ?? null, author: review.autor, stars: review.estrelas, text: originalReviewText(review.texto), language: ctx.language });
    const answer = await askAi(ai, { ...prompt, maxTokens: DRAFT_MAX_TOKENS });
    const text = answer.ok ? cleanDraft(answer.text) : null;
    if (!text) return { ok: false, codigo: "ia" };
    let stored = false;
    await applyAccount(ctx.accountId, (state) => {
      const r = requestDraft(state, id, ctx.origin, { source: "real", write: () => text });
      stored = r.ok;
      return r.estado;
    });
    return stored ? { ok: true, text, charged } : { ok: false, codigo: "fase" };
  });
}

export type StepResult = { ok: true } | { ok: false; codigo: "nao_encontrada" | "fase_errada" };

async function step(accountId: string, change: (state: State) => Result): Promise<StepResult> {
  let outcome: StepResult = { ok: true };
  await applyAccount(accountId, (state) => {
    const r = change(state);
    outcome = r.ok ? { ok: true } : { ok: false, codigo: r.error };
    return r.estado;
  });
  return outcome;
}

export function approveReply(accountId: string, id: string): Promise<StepResult> {
  return step(accountId, (state) => approve(state, id));
}

export function rejectReply(accountId: string, id: string): Promise<StepResult> {
  return step(accountId, (state) => reject(state, id));
}

export async function markReviewsSeen(accountId: string, ids?: readonly string[]): Promise<number> {
  let changed = 0;
  await applyAccount(accountId, (state) => {
    const r = markSeen(state, ids);
    changed = state.avaliacoes.filter((a, index) => a.sinal !== r.estado.avaliacoes[index]?.sinal).length;
    return r.estado;
  });
  return changed;
}

export type GoogleStepFailure = { ok: false; codigo: `g_${GoogleErrorCode}` };

export async function syncGoogleReviews(accountId: string, location: string | null): Promise<{ ok: true; total: number; fetched: number } | GoogleStepFailure> {
  const r = await fetchGoogleReviews(accountId, location);
  if (!r.ok) return { ok: false, codigo: `g_${r.error}` };
  const state = await applyAccount(accountId, (current) => ingest(current, r.value).estado);
  await mirrorAccountSync(accountId, r.value).catch((error: unknown) => console.error("[reviews] mirror into the all-profiles list failed", error));
  return { ok: true, total: state.avaliacoes.length, fetched: r.value.length };
}

export async function publishReply(accountId: string, location: string | null, id: string, seen: string): Promise<{ ok: true; text: string } | { ok: false; codigo: "fase" } | GoogleStepFailure> {
  if (!isGoogleReview(id)) return { ok: false, codigo: "fase" };
  const current = (await readAccount(accountId)).avaliacoes.find((a) => a.id === id);
  const text = current ? publishableText(current) : null;
  if (!text || text !== seen) return { ok: false, codigo: "fase" };
  const r = await replyOnGoogle(accountId, location, id, text);
  if (!r.ok) return { ok: false, codigo: `g_${r.error}` };
  const done = await step(accountId, (state) => publish(state, id, text, new Date().toISOString()));
  return done.ok ? { ok: true, text } : { ok: false, codigo: "fase" };
}
