import { randomUUID } from "node:crypto";

import { db } from "@/features/gbp/test-ledger";
import type { AccountContext } from "@/features/account-api/action";

import { keywordList } from "./readings";
import { accountFiles, aiAnswers, providersWork, table, type PaidFeature } from "./world";

const { POST_AI_ACTIONS } = await import("@/features/account-api/tools/post-ai-tools");
const { researchAccountPrompts } = await import("@/features/ai-prompts/store");
const { sendPaidEmails } = await import("@/features/alerts/email-charge");
const { writeDescriptionOptions } = await import("@/features/description-writer/service");
const { quote } = await import("@/features/gbp/prices");
const { readProfileById } = await import("@/features/health/store");
const { clusterListWithAi } = await import("@/features/keyword-lists/store");
const { keywordIdeas } = await import("@/features/keyword-suggestions/store");
const { changeAccountSchedule } = await import("@/features/posts/scheduling/schedule");
const { fillMonth } = await import("@/features/posts/writing/ai-drafts");
const { runRecommendations } = await import("@/features/recommendations/service");
const { accountReviewsContext, applyAccount } = await import("@/features/reviews/account");
const { draftMany } = await import("@/features/reviews/bulk-drafts");
const { FICTIONAL_REVIEWS } = await import("@/features/reviews/fiction");
const { ingest } = await import("@/features/reviews/machine");
const { draftReply } = await import("@/features/reviews/replies");

const DRAFT = quote("rascunhoIaNossa");
const IMAGE = quote("postImage");
const LOCATION = "accounts/1/locations/1";
const POST = JSON.stringify({ refused: false, title: "Sourdough every Saturday", text: "Sourdough every Saturday. Our bakery bakes it fresh every morning in Austin, and the first batch is out at seven.", button: "learn_more" });
const DESCRIPTIONS = JSON.stringify({
  refused: false,
  options: [
    "Bella Bakery is a bakery in Austin that bakes sourdough and French bread every morning and makes cakes to order for birthdays.",
    "In Austin, Bella Bakery bakes bread before sunrise and serves breakfast at the counter, with cakes made to order.",
    "Bella Bakery is a neighbourhood bakery in Austin with fresh bread, breakfast and cakes made to order for any celebration.",
  ],
});
const RECOMMENDATIONS = JSON.stringify({
  actions: [
    { title: "Write a description", detail: "The description is missing.", screen: "profile" },
    { title: "Reply to reviews", detail: "Few reviews have a reply.", screen: "reviews" },
    { title: "Post every week", detail: "No post in the last 30 days.", screen: "posts" },
    { title: "Add photos", detail: "The profile has 4 photos.", screen: "profile" },
    { title: "Track bakery austin", detail: "Nobody tracks it yet.", screen: "campaigns" },
  ],
});
const PROMPTS = Array.from({ length: 20 }, (_, i) => `${i + 1}. Which bakery in Austin has the best bread number ${i + 1}?`).join("\n");

async function api(name: string, accountId: string, args: Record<string, unknown>): Promise<boolean> {
  const action = POST_AI_ACTIONS.find((item) => item.name === name)!;
  await action.run({ accountId } as AccountContext, action.input.parse(args));
  return true;
}

function month(withImage: boolean, price: number): PaidFeature {
  return {
    price,
    saves: [accountFiles],
    async ready({ accountId, profileId }, key) {
      aiAnswers(POST);
      const request = { count: 1, weekdays: [0, 1, 2, 3, 4, 5, 6], topic: "", language: "en", tone: "friendly", start: "2027-02-01", timeZone: "America/Chicago", withImage } as const;
      return async () => (await fillMonth(accountId, profileId, { ...request, weekdays: [...request.weekdays] }, key)).ok;
    },
  };
}

export const WRITING = {
  recommendations: {
    price: DRAFT,
    saves: [table("profile_recommendations")],
    async ready({ accountId, profileId }, key) {
      aiAnswers(RECOMMENDATIONS);
      await readProfileById(accountId, profileId, "health-first");
      return async () => (await runRecommendations(accountId, profileId, "en", key)).ok;
    },
  },
  "description-draft": {
    price: DRAFT,
    saves: [],
    async ready({ accountId, profileId }, key) {
      aiAnswers(DESCRIPTIONS);
      return async () => (await writeDescriptionOptions(accountId, profileId, { notes: "", language: "en" }, key)).ok;
    },
  },
  "keyword-ideas": {
    price: DRAFT,
    saves: [],
    async ready({ accountId, profileId }, key) {
      aiAnswers("sourdough austin\nbirthday cakes austin");
      return async () => (await keywordIdeas(accountId, profileId, "en", key)).ok;
    },
  },
  "keyword-clusters": {
    price: DRAFT,
    saves: [table("keyword_lists")],
    async ready(business, key) {
      aiAnswers("Bread: 1, 2");
      const list = await keywordList(business);
      return async () => (await clusterListWithAi(business.accountId, list, null, "en", key)).ok;
    },
  },
  "ai-prompts": {
    price: DRAFT,
    saves: [table("ai_prompt_sets")],
    async ready({ accountId, profileId }, key) {
      aiAnswers(PROMPTS);
      return async () => (await researchAccountPrompts(accountId, key, "en", profileId)).ok;
    },
  },
  "post-draft": {
    price: DRAFT,
    saves: [accountFiles],
    async ready({ accountId }, key) {
      aiAnswers(POST);
      return () => api("write_post_draft", accountId, { topic: "sourdough every Saturday", day: "2027-02-01", idempotency_key: key });
    },
  },
  "post-image": {
    price: IMAGE,
    saves: [accountFiles, table("arquivos")],
    async ready({ accountId }, key) {
      await changeAccountSchedule(accountId, { tipo: "criar", id: "post-1", postType: "novidade", titulo: "Bread", texto: "Fresh bread every morning.", dia: "2027-02-01", cta: { tipo: "nenhum" } });
      return () => api("generate_post_image", accountId, { prompt: "Warm sourdough loaves on a wooden counter", post_id: "post-1", idempotency_key: key });
    },
  },
  "post-month": month(false, DRAFT),
  "post-month-image": month(true, DRAFT + IMAGE),
  rascunho: {
    price: DRAFT,
    saves: [accountFiles],
    async ready({ accountId }, key) {
      aiAnswers("Thank you for coming in, Ana!");
      await applyAccount(accountId, (state) => ingest(state, FICTIONAL_REVIEWS).estado);
      return async () => (await draftReply(await accountReviewsContext(accountId, "en"), "fic-ana", key)).ok;
    },
  },
  "review-bulk": {
    price: DRAFT,
    saves: [table("profile_reviews", { on: ["UPDATE"], when: "NEW.state = 'awaiting'" })],
    async ready({ accountId, profileId }, key) {
      aiAnswers("Thank you for coming in, Ana!");
      const reviewName = `review-${randomUUID()}`;
      await db.profileReview.create({ data: { accountId, location: LOCATION, reviewName, author: "Ana", stars: 5, text: "Kind staff", reviewedAt: new Date(), syncedAt: new Date() } });
      return async () => {
        const done = await draftMany(accountId, [{ id: profileId, name: "Bella Bakery", location: LOCATION }], { names: [reviewName], language: "en" }, key);
        return done.ok && done.drafted === 1;
      };
    },
  },
  "alert-email": {
    price: quote("alertEmail"),
    saves: [],
    ready: async ({ accountId }, key) => async () => {
      const send = async () => {
        if (!providersWork()) throw new Error("the mail server is down");
      };
      return (await sendPaidEmails(accountId, ["owner@example.test"], { subject: "A new review", html: "<p>A new review</p>", reference: key }, { ready: async () => true, send })).sent === 1;
    },
  },
} satisfies Record<string, PaidFeature>;
