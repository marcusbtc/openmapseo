import "server-only";

import { dataForSeoCredentials, storeDeps } from "@/features/engines/store";
import { textAi } from "@/platform/ai/saved";
import { askAi } from "@/platform/ai/text";

import type { SentimentDeps } from "./run";

export async function liveSentimentDeps(accountId: string): Promise<SentimentDeps> {
  const config = await textAi();
  return {
    now: () => new Date(),
    ask: (request) => (config ? askAi(config, request) : Promise.resolve({ ok: false, failure: "unavailable", detail: "off" })),
    call: storeDeps(accountId).call,
    aiOn: config !== null,
    readerOn: dataForSeoCredentials() !== null,
  };
}

export const sentimentAiOn = async () => (await textAi()) !== null;
export const competitorReaderOn = () => dataForSeoCredentials() !== null;
