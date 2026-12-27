import type { DataHints } from "@/platform/hosted/providers";

import { IDEAS_ENDPOINT, type Call, type CallResponse } from "./dataforseo";
import { readGoogleAdsResult } from "./google-ads";

const KNOWN_MAX = 1_000;
const NAMES_MAX = 20;

export type HintedCall = (endpoint: string, body?: unknown, hints?: DataHints) => Promise<CallResponse>;

function keywordsIn({ ok, corpo: body }: CallResponse): string[] {
  const task = (body as { tasks?: ReadonlyArray<{ result?: unknown }> } | null)?.tasks?.[0];
  return ok && Array.isArray(task?.result) ? readGoogleAdsResult(task.result).map(({ keyword }) => keyword) : [];
}

export function ideasInTurn(ask: HintedCall, { known, names }: { known: readonly string[]; names: readonly string[] }): Call {
  const seen = new Set(known);
  let about: readonly string[] = [];
  let turn: Promise<unknown> = Promise.resolve();
  return (endpoint, body) => {
    if (endpoint !== IDEAS_ENDPOINT) return ask(endpoint, body);
    const answer = turn.then(async () => {
      const response = await ask(endpoint, body, { known: [...seen].slice(0, KNOWN_MAX), about });
      about = names.slice(0, NAMES_MAX);
      for (const keyword of keywordsIn(response)) seen.add(keyword);
      return response;
    });
    turn = answer.catch(() => undefined);
    return answer;
  };
}
