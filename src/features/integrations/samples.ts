import { campaignBalanceAlert, compareSnapshots, newReviewAlerts, postFailedAlert, rankDropAlerts, type Alert, type Listing } from "@/features/alerts/rules";
import { summarizeSlot } from "@/features/campaigns/model";
import { publishErrorKey } from "@/features/posts/publish-errors";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@/features/webhooks/events";
import { alertContent, eventBody, runFinishedContent, type EventContent } from "@/features/webhooks/payload";
import { translator } from "@/platform/i18n/translator";

export type SampleEvent = WebhookEvent | "test";

export const SAMPLE_EVENTS: readonly SampleEvent[] = [...WEBHOOK_EVENTS, "test"];

const SAMPLE_AT = new Date("2026-12-18T12:00:00.000Z");
const SAMPLE_DAY = "2026-12-18";
const PROFILE_ID = "cmprofile0sample0000000001";
const CAMPAIGN_ID = "cmcampaign0sample000000001";
const POST_ID = "post-2026-12-18-sample";
const ALERTS_PATH = "/app/alerts";

const DELIVERY_IDS: Record<SampleEvent, string> = {
  "review.new": "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b01",
  "rank.changed": "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b02",
  "profile.changed": "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b03",
  "run.finished": "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b04",
  "balance.low": "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b05",
  "post.failed": "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b06",
  test: "0f8b6c1e-4d2a-4b7e-9c51-2a6e8d3f1b07",
};

export type SampleWords = { business: string; author: string; review: string; keyword: string; secondKeyword: string; postTitle: string; postText: string };

export function sampleWords(locale: string): SampleWords {
  const t = translator(locale, "site.docs.automation.sample");
  return { business: t("business"), author: t("author"), review: t("review"), keyword: t("keyword"), secondKeyword: t("secondKeyword"), postTitle: t("postTitle"), postText: t("postText") };
}

function listing(words: SampleWords, phone: string): Listing {
  return { title: words.business, address: null, phone, site: null, category: null, categories: [], description: null, hours: null, openStatus: null, googleEdited: false };
}

function first(alerts: Alert[], event: SampleEvent): Alert {
  const alert = alerts[0];
  if (!alert) throw new Error(`no sample alert for ${event}`);
  return alert;
}

function alertFor(event: Exclude<SampleEvent, "run.finished" | "test">, words: SampleWords, locale: string): Alert {
  const t = translator(locale, "alertas");
  switch (event) {
    case "review.new":
      return first(newReviewAlerts(words.business, PROFILE_ID, [{ id: "sample-review", author: words.author, rating: 5, text: words.review, date: SAMPLE_DAY, answered: false }], { negativeRating: 3 }, t), event);
    case "rank.changed":
      return first(rankDropAlerts(words.business, PROFILE_ID, [{ keyword: words.keyword, before: 2, now: 6 }], 3, SAMPLE_DAY, t), event);
    case "profile.changed":
      return first(
        compareSnapshots(words.business, PROFILE_ID, { listing: listing(words, "+1 202 555 0143"), seenReviews: [], status: "ok" }, { listing: listing(words, "+1 202 555 0199"), reviews: [], status: "ok" }, { negativeRating: 3 }, SAMPLE_DAY, t),
        event,
      );
    case "balance.low":
      return campaignBalanceAlert(words.business, { campaignId: CAMPAIGN_ID, profileId: PROFILE_ID, keywords: [words.keyword, words.secondKeyword], needed: 34, balance: 12, slotAt: SAMPLE_AT }, t);
    case "post.failed":
      return postFailedAlert({ postId: POST_ID, title: words.postTitle, code: "recusado", detail: null }, translator(locale, "app.calendario")(`publishError.${publishErrorKey("recusado")}`), t, SAMPLE_AT);
  }
}

function runRow(average: number, inTop3: number, arp: number, atrp: number) {
  return { status: "done", credits: 17, average, inTop3, total: 49, finishedAt: SAMPLE_AT, metrics: { depth: 20, missRank: 21, total: 49, found: 44, inTop3, arp, atrp, solv: Math.round((inTop3 / 49) * 100) } };
}

export function sampleContent(event: SampleEvent, locale: string, origin: string): EventContent {
  const words = sampleWords(locale);
  if (event === "test") {
    const t = translator(locale, "app.webhooks");
    return { title: t("testTitle"), lines: [t("testBody")], link: null };
  }
  if (event === "run.finished") {
    const { summary } = summarizeSlot(SAMPLE_AT, [runRow(3.4, 21, 3.1, 4.6), runRow(5.2, 12, 4.8, 6.9)]);
    return runFinishedContent({ name: words.business, campaignId: CAMPAIGN_ID, profileId: PROFILE_ID, slotAt: SAMPLE_AT, summary, base: origin }, translator(locale, "alertas"));
  }
  const alert = alertFor(event, words, locale);
  return alertContent({ ...alert, id: `cmalert0sample0000000000${SAMPLE_EVENTS.indexOf(event) + 1}` }, `${origin}${ALERTS_PATH}`);
}

export function sampleBody(event: SampleEvent, locale: string, origin: string): string {
  return eventBody(DELIVERY_IDS[event], event, sampleContent(event, locale, origin), SAMPLE_AT);
}

export function samplePayload(event: SampleEvent, locale: string, origin: string): string {
  return JSON.stringify(JSON.parse(sampleBody(event, locale, origin)), null, 2);
}
