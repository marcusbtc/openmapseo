import "server-only";

import { stillOn, type AutoReplyTarget } from "./auto-reply";
import { sameReply, sameReview } from "./auto-reply-model";
import { dropDraft, leaveDraft, publishedData, WORKING, type AutoRow } from "./auto-reply-rows";
import { approveMany, type ClaimedReply, type PublishDeps, type PublishGuard, type PublishItemResult, type SendCheck } from "../bulk-publish";
import type { InboxState } from "../inbox/inbox";
import { storedReviewText } from "../inbox/inbox-seed";
import { dropAccountDrafts } from "../sync/stage-sync";
import { accountReviewsRoot, readFrom } from "../store";

async function personWrote(accountId: string, claimed: ClaimedReply): Promise<boolean> {
  const state = await readFrom(accountReviewsRoot(), accountId);
  const phase = state.avaliacoes.find((review) => review.id === claimed.reviewName)?.fase;
  return (phase?.tipo === "aguardando" || phase?.tipo === "aprovada") && phase.texto !== claimed.draft;
}

export async function dropAnswered(row: AutoRow & { reviewName: string }, from: readonly InboxState[], reply: string, at: Date): Promise<boolean> {
  const held = await dropDraft(row, from, "answered", at, { googleReply: reply });
  if (held) await dropAccountDrafts(row.accountId, [row.reviewName]);
  return held;
}

function sendGuard(target: AutoReplyTarget, reviewedAt: Date, deps: Omit<PublishDeps, "perRun">): PublishGuard {
  const { accountId } = target;
  const stop = (code: string): SendCheck => ({ kind: "stop", code });
  return {
    owns: WORKING,
    published: publishedData,
    async check(google, claimed) {
      const row = { ...claimed, accountId };
      const live = await google.read(claimed.location, claimed.reviewName);
      if (live.respostaGoogle !== null) {
        if (sameReply(live.respostaGoogle, claimed.draft)) return { kind: "sent", text: live.respostaGoogle };
        await dropAnswered(row, ["publishing"], live.respostaGoogle, deps.now());
        return stop("answered");
      }
      if (!sameReview(claimed, { stars: live.estrelas, text: storedReviewText(live.texto) })) {
        await leaveDraft(row, ["publishing"], "review_changed", deps.now());
        return stop("review_changed");
      }
      await deps.pace.wait(claimed.location);
      if (await personWrote(accountId, claimed)) {
        await dropDraft(row, ["publishing"], "person", deps.now());
        return stop("person");
      }
      if (!(await stillOn(target, reviewedAt))) {
        await leaveDraft(row, ["publishing"], "turned_off", deps.now());
        return stop("turned_off");
      }
      return { kind: "send" };
    },
  };
}

export async function publishAutoReply(target: AutoReplyTarget, review: { reviewName: string; reviewedAt: Date }, deps: Omit<PublishDeps, "perRun">): Promise<Pick<PublishItemResult, "status" | "code">> {
  const done = await approveMany(target.accountId, [target.profile], [{ id: review.reviewName }], { ...deps, perRun: 1 }, sendGuard(target, review.reviewedAt, deps));
  if (!done.ok) return { status: "queued", code: done.codigo.replace(/^g_/, "") };
  return done.results[0] ?? { status: "skipped", code: null };
}
