import { originalReviewText } from "@/platform/google-business/review-text";
import "server-only";

import { randomUUID } from "node:crypto";

import { askAnthropic } from "@/platform/ai/anthropic";
import { db } from "@/platform/db/db";
import type { GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import { fetchGoogleReviews, replyOnGoogle } from "@/platform/google-business/replies";
import { isGoogleReview } from "@/platform/google-business/replies-api";

import { applyAccount, readAccount, type ReviewsContext } from "./account";
import { cleanDraft, draftPrompt, DRAFT_MAX_TOKENS } from "./ai-draft";
import { chargeDraft, refundDraft } from "./draft-charge";
import { mirrorAccountSync } from "./inbox-store";
import { approve, deliver, ingest, markSeen, publish, publishableText, reject, requestDraft, type Result, type State } from "./machine";

export type DraftResult = { ok: true; text: string; charged: number } | { ok: false; codigo: "fase" | "saldo" | "ia" };

function draftTextOf(state: State, id: string): string {
  const phase = state.avaliacoes.find((a) => a.id === id)?.fase;
  return phase && phase.tipo !== "sem_rascunho" ? phase.texto : "";
}

export async function draftReply(ctx: ReviewsContext, id: string, key: string = randomUUID()): Promise<DraftResult> {
  if (!ctx.ai) {
    let ok = false;
    const state = await applyAccount(ctx.accountId, (current) => {
      const r = requestDraft(current, id, ctx.origem, ctx.writer);
      ok = r.ok;
      return r.estado;
    });
    return ok ? { ok: true, text: draftTextOf(state, id), charged: 0 } : { ok: false, codigo: "fase" };
  }
  const review = (await readAccount(ctx.accountId)).avaliacoes.find((a) => a.id === id);
  if (!review || review.fase.tipo !== "sem_rascunho") return { ok: false, codigo: "fase" };
  const reference = `rascunho:${id.slice(0, 80)}:${key}`;
  const charge = await chargeDraft(ctx.accountId, reference);
  if (!charge.ok) return { ok: false, codigo: "saldo" };
  const profile = await db.googleProfile.findFirst({
    where: { accountId: ctx.accountId, active: true },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { name: true },
  });
  const prompt = draftPrompt({ business: profile?.name ?? null, author: review.autor, stars: review.estrelas, text: originalReviewText(review.texto), language: ctx.language });
  const answer = await askAnthropic(ctx.ai, { ...prompt, maxTokens: DRAFT_MAX_TOKENS });
  const text = answer.ok ? cleanDraft(answer.text) : null;
  if (!text) {
    await refundDraft(ctx.accountId, charge.charged, reference);
    return { ok: false, codigo: "ia" };
  }
  let ok = false;
  await applyAccount(ctx.accountId, (state) => {
    const r = requestDraft(state, id, ctx.origem, { source: "real", escrever: () => text });
    ok = r.ok;
    return r.estado;
  });
  if (!ok) {
    await refundDraft(ctx.accountId, charge.charged, reference);
    return { ok: false, codigo: "fase" };
  }
  return { ok: true, text, charged: charge.charged };
}

export type StepResult = { ok: true } | { ok: false; codigo: "nao_encontrada" | "fase_errada" };

async function step(accountId: string, change: (state: State) => Result): Promise<StepResult> {
  let outcome: StepResult = { ok: true };
  await applyAccount(accountId, (state) => {
    const r = change(state);
    outcome = r.ok ? { ok: true } : { ok: false, codigo: r.erro };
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

export type DeliverResult = { ok: true; link: string } | { ok: false; codigo: "nao_encontrada" | "fase_errada" };

export async function deliverReply(accountId: string, id: string, phone: string | null): Promise<DeliverResult> {
  let outcome: DeliverResult = { ok: false, codigo: "nao_encontrada" };
  await applyAccount(accountId, (current) => {
    const r = deliver(current, id, phone);
    const phase = r.estado.avaliacoes.find((a) => a.id === id)?.fase;
    if (r.ok && phase?.tipo === "entregue") outcome = { ok: true, link: phase.link };
    else outcome = { ok: false, codigo: r.ok || r.erro === "nao_encontrada" ? "nao_encontrada" : "fase_errada" };
    return r.estado;
  });
  return outcome;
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

export async function syncGoogleReviews(accountId: string): Promise<{ ok: true; total: number } | GoogleStepFailure> {
  const r = await fetchGoogleReviews(accountId);
  if (!r.ok) return { ok: false, codigo: `g_${r.erro}` };
  const state = await applyAccount(accountId, (current) => ingest(current, r.valor).estado);
  await mirrorAccountSync(accountId, r.valor).catch((error: unknown) => console.error("[reviews] mirror into the all-profiles list failed", error));
  return { ok: true, total: state.avaliacoes.length };
}

export async function publishReply(accountId: string, id: string, seen: string): Promise<{ ok: true; text: string } | { ok: false; codigo: "fase" } | GoogleStepFailure> {
  if (!isGoogleReview(id)) return { ok: false, codigo: "fase" };
  const current = (await readAccount(accountId)).avaliacoes.find((a) => a.id === id);
  const text = current ? publishableText(current) : null;
  if (!text || text !== seen) return { ok: false, codigo: "fase" };
  const r = await replyOnGoogle(accountId, id, text);
  if (!r.ok) return { ok: false, codigo: `g_${r.erro}` };
  const done = await step(accountId, (state) => publish(state, id, text, new Date().toISOString()));
  return done.ok ? { ok: true, text } : { ok: false, codigo: "fase" };
}
