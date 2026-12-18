import { CALLS_PER_MINUTE } from "@/features/account-api/rate";

import { N8N_TEMPLATES, SECRET_PLACEHOLDER } from "./n8n-templates";
import { exampleRequest, exampleResponse, restExamples, type RestExample } from "./rest-examples";
import { sampleWords, samplePayload, type SampleEvent } from "./samples";
import { makeFormulas, nodeVerifyCode, zapierVerifyCode } from "./snippets";

export const N8N_TEMPLATE_PATH = "/integrations/n8n";

const SAMPLE_VALUES: Record<SampleEvent, string> = {
  "review.new": "sampleReviewNew",
  "rank.changed": "sampleRankChanged",
  "profile.changed": "sampleProfileChanged",
  "run.finished": "sampleRunFinished",
  "balance.low": "sampleBalanceLow",
  "post.failed": "samplePostFailed",
  test: "sampleTest",
};

export function automationDocValues(locale: string, origin: string): Record<string, string | number> {
  const api = `${origin}/api/account/v1`;
  const examples = Object.fromEntries(restExamples(sampleWords(locale)).map((example) => [example.id, example])) as Record<RestExample["id"], RestExample>;
  const [review, grids, balance] = N8N_TEMPLATES.map((file) => `${origin}${N8N_TEMPLATE_PATH}/${file}`);
  return {
    api,
    perMinute: CALLS_PER_MINUTE,
    errorShape: '`{"error":{"code","message"}}`',
    secretPlaceholder: `\`${SECRET_PLACEHOLDER}\``,
    zapierCode: zapierVerifyCode(),
    nodeCode: nodeVerifyCode(),
    makeFormulas: makeFormulas(),
    n8nReview: review!,
    n8nGrids: grids!,
    n8nBalance: balance!,
    ...Object.fromEntries(Object.entries(SAMPLE_VALUES).map(([event, name]) => [name, samplePayload(event as SampleEvent, locale, origin)])),
    gridRequest: exampleRequest(api, examples.grid),
    gridResponse: exampleResponse(examples.grid),
    healthRequest: exampleRequest(api, examples.health),
    healthResponse: exampleResponse(examples.health),
    reviewsRequest: exampleRequest(api, examples.reviews),
    reviewsResponse: exampleResponse(examples.reviews),
    postRequest: exampleRequest(api, examples.post),
    postResponse: exampleResponse(examples.post),
  };
}
