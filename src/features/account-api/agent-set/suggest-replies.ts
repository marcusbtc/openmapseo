import "server-only";

import { z } from "zod";

import { db } from "@/platform/db/db";
import { takeOver } from "@/features/reviews/auto-reply/auto-reply-rows";
import { APPROVE_MAX } from "@/features/reviews/bulk-publish";
import { EMPTY_FILTER, locationsOf } from "@/features/reviews/inbox/inbox";
import { listInbox } from "@/features/reviews/inbox/inbox-store";

import { defineAction } from "../action";
import { inboxView, review } from "../tools/review-view";
import { keyProfiles } from "../tools/review-tools";

const LONGEST_REPLY = 4000;
const PAGE = 200;

export const suggestReplies = defineAction({
  name: "suggest_review_replies",
  description:
    "Save replies you wrote as drafts for the person to approve, when they have not approved the texts yet. Nothing goes public. Where the chat shows cards, the person edits and publishes each one in the card; otherwise show the texts and call approve_review_replies_bulk after a yes. A review that already has a reply on Google keeps it. Free.",
  scope: "write",
  method: "POST",
  path: "/reviews/suggest-replies",
  input: z.object({ items: z.array(z.object({ id: z.string().min(1).max(300).describe("Review id from list_reviews."), text: z.string().trim().min(1).max(LONGEST_REPLY) }).strict()).min(1).max(APPROVE_MAX) }),
  output: z.object({ total: z.number().describe("Drafts saved."), reviews: z.array(review), notSaved: z.array(z.string()).describe("Ids that are unknown or already have a reply.") }),
  async run(context, args) {
    const items = args.items as Array<{ id: string; text: string }>;
    const profiles = await keyProfiles(context, undefined);
    const locations = locationsOf(profiles, { profileId: null });
    const ids = items.map((item) => item.id);
    await takeOver(context.accountId, { reviewName: { in: ids }, location: { in: locations } }, new Date());
    const saved = new Set<string>();
    for (const { id, text } of items) {
      const done = await db.profileReview.updateMany({
        where: { accountId: context.accountId, reviewName: id, location: { in: locations }, googleReply: null, state: { in: ["none", "awaiting", "approved", "failed"] } },
        data: { state: "awaiting", draft: text, errorCode: null, errorText: null },
      });
      if (done.count) saved.add(id);
    }
    const page = await listInbox(context.accountId, profiles, { ...EMPTY_FILTER, states: ["awaiting"] }, { offset: 0, limit: PAGE });
    return { total: saved.size, reviews: page.rows.filter((row) => saved.has(row.id)).map(inboxView), notSaved: ids.filter((id) => !saved.has(id)) };
  },
});
