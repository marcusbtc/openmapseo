import { chargedWork, type Charge } from "@/features/gbp/charged-work";
import type { AiAnswer, AiConfig, AiRequest } from "@/platform/ai/text";

import { parsePromptAnswer, researchRequest, RESEARCH_MAX_TOKENS, type PromptLanguage, type ResearchFacts } from "./model";

const MIN_USEFUL = 5;

type ResearchReference = `ai-prompts:${string}`;

export type ResearchDeps = {
  config: AiConfig | null;
  ask: (config: AiConfig, request: AiRequest) => Promise<AiAnswer>;
  facts: (accountId: string, profileId: string) => Promise<Omit<ResearchFacts, "language">>;
  charge: (accountId: string, reference: ResearchReference) => Charge<{ ok: false; code: "balance" | "repeat" }>;
  save: (accountId: string, profileId: string, prompts: string[]) => Promise<void>;
};

export type ResearchResult = { ok: true; prompts: string[]; charged: number } | { ok: false; code: "off" | "invalid" | "balance" | "repeat" | "ai" };

export function researchReference(profileId: string, key: string): ResearchReference {
  return `ai-prompts:${profileId}:${key}`;
}

export async function researchPrompts(accountId: string, profileId: string, key: string, language: PromptLanguage, deps: ResearchDeps): Promise<ResearchResult> {
  const { config } = deps;
  if (!config) return { ok: false, code: "off" };
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, code: "invalid" };
  const facts = await deps.facts(accountId, profileId);
  return chargedWork(
    deps.charge(accountId, researchReference(profileId, key)),
    ({ code }): ResearchResult => ({ ok: false, code }),
    async ({ charged }): Promise<ResearchResult> => {
      const answer = await deps.ask(config, { ...researchRequest({ ...facts, language }), maxTokens: RESEARCH_MAX_TOKENS });
      const prompts = answer.ok ? parsePromptAnswer(answer.text) : [];
      if (prompts.length < MIN_USEFUL) return { ok: false, code: "ai" };
      try {
        await deps.save(accountId, profileId, prompts);
      } catch {
        return { ok: false, code: "ai" };
      }
      return { ok: true, prompts, charged };
    },
  );
}
