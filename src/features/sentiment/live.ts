import "server-only";

import { dataForSeoCredentials, storeDeps } from "@/features/engines/store";
import { anthropicFromEnv, askAnthropic } from "@/platform/ai/anthropic";

import type { SentimentDeps } from "./run";

export function liveSentimentDeps(accountId: string): SentimentDeps {
  const config = anthropicFromEnv();
  return {
    now: () => new Date(),
    ask: (request) => (config ? askAnthropic(config, request) : Promise.resolve({ ok: false, failure: "unavailable", detail: "off" })),
    call: storeDeps(accountId).call,
    aiOn: config !== null,
    readerOn: dataForSeoCredentials() !== null,
  };
}

export const sentimentAiOn = () => anthropicFromEnv() !== null;
export const competitorReaderOn = () => dataForSeoCredentials() !== null;
