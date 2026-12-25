import "server-only";

import { spendCredits } from "@/features/gbp/record";

import { cleanDraft } from "../ai-draft";
import { stillOn, type AutoReplyTarget } from "./auto-reply";
import { replyProblem } from "./auto-reply-check";
import { autoReference, dropDraft, WORKING } from "./auto-reply-rows";
import { askForReply, BULK_DRAFT_ITEM, bulkDraftPrice, claimDraft, releaseDraft, settleDraft, type DraftDeps, type DraftRow } from "../bulk-drafts";
import { openCharge, refundDraft } from "../draft-charge";

export type AutoDraftResult = "drafted" | "refused" | "busy" | "turned_off" | "price_changed" | "no_credits" | "ai_unavailable";

async function chargeOnce(accountId: string, reference: ReturnType<typeof autoReference>): Promise<number | null> {
  const spent = await spendCredits(accountId, BULK_DRAFT_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return null;
  return spent.charged > 0 ? spent.charged : openCharge(accountId, reference);
}

export async function writeAutoDraft(target: AutoReplyTarget, row: DraftRow & { reviewedAt: Date }, deps: DraftDeps): Promise<AutoDraftResult> {
  const { accountId } = target;
  const { config } = deps;
  if (!config) return "ai_unavailable";
  if (!(await claimDraft(accountId, row.id, deps.now(), WORKING))) return "busy";
  const claimed = { id: row.id, accountId, draft: null };
  const giveBack = async <T extends AutoDraftResult>(result: T): Promise<T> => {
    await releaseDraft(row.id);
    return result;
  };
  if (!(await stillOn(target, row.reviewedAt))) {
    await dropDraft(claimed, ["drafting"], "turned_off", deps.now());
    return "turned_off";
  }
  if (bulkDraftPrice() > target.credits) return giveBack("price_changed");
  const reference = autoReference(row.id);
  const charged = await chargeOnce(accountId, reference);
  if (charged === null) return giveBack("no_credits");
  const answer = await askForReply(config, row, target.profile.name, target.language, deps.ask);
  if (answer === null) {
    await refundDraft(accountId, charged, reference);
    return giveBack("ai_unavailable");
  }
  const text = cleanDraft(answer);
  if (!text || replyProblem(answer, target.contacts)) {
    await dropDraft(claimed, ["drafting"], "text_refused", deps.now());
    return "refused";
  }
  const settled = await settleDraft(row.id, text, charged, { ...WORKING, stars: row.stars, text: row.text });
  return settled ? "drafted" : giveBack("busy");
}
