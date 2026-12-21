import type { AnthropicAnswer, AnthropicConfig } from "@/platform/ai/anthropic";

import { parsePromptAnswer, researchRequest, RESEARCH_MAX_TOKENS, type PromptLanguage, type ResearchFacts } from "./model";

const MIN_USEFUL = 5;

export type ResearchDeps = {
  config: AnthropicConfig | null;
  ask: (config: AnthropicConfig, request: { system: string; user: string; maxTokens: number }) => Promise<AnthropicAnswer>;
  facts: (accountId: string, profileId: string) => Promise<Omit<ResearchFacts, "language">>;
  charge: (accountId: string, reference: string) => Promise<{ ok: true; charged: number } | { ok: false; code: "balance" | "repeat" }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  save: (accountId: string, profileId: string, prompts: string[]) => Promise<void>;
};

export type ResearchResult = { ok: true; prompts: string[]; charged: number } | { ok: false; code: "off" | "invalid" | "balance" | "repeat" | "ai" };

export function researchReference(profileId: string, key: string): string {
  return `ai-prompts:${profileId}:${key}`;
}

export async function researchPrompts(accountId: string, profileId: string, key: string, language: PromptLanguage, deps: ResearchDeps): Promise<ResearchResult> {
  if (!deps.config) return { ok: false, code: "off" };
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, code: "invalid" };
  const facts = await deps.facts(accountId, profileId);
  const reference = researchReference(profileId, key);
  const paid = await deps.charge(accountId, reference);
  if (!paid.ok) return { ok: false, code: paid.code };
  const answer = await deps.ask(deps.config, { ...researchRequest({ ...facts, language }), maxTokens: RESEARCH_MAX_TOKENS });
  const prompts = answer.ok ? parsePromptAnswer(answer.text) : [];
  if (prompts.length < MIN_USEFUL) {
    await deps.refund(accountId, paid.charged, reference);
    return { ok: false, code: "ai" };
  }
  try {
    await deps.save(accountId, profileId, prompts);
  } catch {
    await deps.refund(accountId, paid.charged, reference);
    return { ok: false, code: "ai" };
  }
  return { ok: true, prompts, charged: paid.charged };
}
