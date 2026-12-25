export const TEXT_AIS = ["anthropic", "openai", "gemini"] as const;
export type TextAi = (typeof TEXT_AIS)[number];

export const DEFAULT_TEXT_MODEL: Record<TextAi, string> = {
  anthropic: "claude-haiku-5-5",
  openai: "gpt-6-luna",
  gemini: "gemini-3.5-flash-lite",
};

export type OwnAiConfig = { provider: TextAi; apiKey: string; model: string };
export type AiConfig = OwnAiConfig | { provider: "openmapseo"; apiKey?: undefined; model?: undefined };
export type AiRequest = { system: string; user: string; maxTokens: number };
export type AiFailure = "key" | "model" | "rejected" | "unavailable";
export type AiAnswer = { ok: true; text: string; inputTokens: number; outputTokens: number } | { ok: false; failure: AiFailure; detail: string };

const TIMEOUT_MS = 30_000;
const THINKING_ROOM = 4_000;
const SAFE_CODE = /^[\w-]{1,60}$/;

type Json = Record<string, unknown>;
type Call = { url: string; headers: Record<string, string>; body: Json };
type Reading = { text: string; stop: "end" | "limit" | "refused"; inputTokens: number; outputTokens: number };
type Provider = { call(config: OwnAiConfig, request: AiRequest): Call; read(body: Json): Reading };

function record(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function records(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function joined(parts: Json[]): string {
  return parts
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

const ANTHROPIC_ALWAYS_THINKS = /^claude-(fable|mythos)|^claude-(opus|sonnet)-(5-[5-9]|[6-9])/;

function anthropicThinking(model: string, maxTokens: number): Json {
  if (ANTHROPIC_ALWAYS_THINKS.test(model)) return { max_tokens: maxTokens + THINKING_ROOM, output_config: { effort: "low" } };
  return { max_tokens: maxTokens, thinking: { type: "disabled" } };
}

function openAiThinking(model: string, maxTokens: number): Json {
  if (/^gpt-[34]|^chatgpt/.test(model)) return { max_output_tokens: maxTokens };
  if (/^gpt-(5\.\d|6)/.test(model) && !/pro|codex/.test(model)) return { max_output_tokens: maxTokens, reasoning: { effort: "none" } };
  return { max_output_tokens: maxTokens + THINKING_ROOM, reasoning: { effort: "low" } };
}

function geminiThinking(model: string, maxTokens: number): Json {
  const room = { maxOutputTokens: maxTokens + THINKING_ROOM };
  if (!model.startsWith("gemini-3")) return room;
  return { ...room, thinkingConfig: { thinkingLevel: model.includes("flash-lite") ? "minimal" : "low" } };
}

const PROVIDERS: Record<TextAi, Provider> = {
  anthropic: {
    call: ({ apiKey, model }, { system, user, maxTokens }) => ({
      url: "https://api.anthropic.com/v1/messages",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: { model, system, messages: [{ role: "user", content: user }], ...anthropicThinking(model, maxTokens) },
    }),
    read(body) {
      const usage = record(body.usage);
      return {
        text: joined(records(body.content).filter((block) => block.type === "text")),
        stop: body.stop_reason === "max_tokens" ? "limit" : body.stop_reason === "refusal" ? "refused" : "end",
        inputTokens: count(usage.input_tokens),
        outputTokens: count(usage.output_tokens),
      };
    },
  },
  openai: {
    call: ({ apiKey, model }, { system, user, maxTokens }) => ({
      url: "https://api.openai.com/v1/responses",
      headers: { authorization: `Bearer ${apiKey}` },
      body: { model, instructions: system, input: user, store: false, ...openAiThinking(model, maxTokens) },
    }),
    read(body) {
      const content = records(body.output)
        .filter((item) => item.type === "message")
        .flatMap((item) => records(item.content));
      const reason = record(body.incomplete_details).reason;
      const usage = record(body.usage);
      return {
        text: joined(content.filter((part) => part.type === "output_text")),
        stop: reason === "max_output_tokens" ? "limit" : reason === "content_filter" || content.some((part) => part.type === "refusal") ? "refused" : "end",
        inputTokens: count(usage.input_tokens),
        outputTokens: count(usage.output_tokens),
      };
    },
  },
  gemini: {
    call: ({ apiKey, model }, { system, user, maxTokens }) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { "x-goog-api-key": apiKey },
      body: { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: geminiThinking(model, maxTokens) },
    }),
    read(body) {
      const candidate = records(body.candidates)[0] ?? {};
      const finish = candidate.finishReason;
      const usage = record(body.usageMetadata);
      const refused = Boolean(record(body.promptFeedback).blockReason) || (typeof finish === "string" && !["STOP", "MAX_TOKENS", "FINISH_REASON_UNSPECIFIED"].includes(finish));
      return {
        text: joined(records(record(candidate.content).parts).filter((part) => part.thought !== true)),
        stop: finish === "MAX_TOKENS" ? "limit" : refused ? "refused" : "end",
        inputTokens: count(usage.promptTokenCount),
        outputTokens: count(usage.candidatesTokenCount) + count(usage.thoughtsTokenCount),
      };
    },
  },
};

export const isTextAi = (value: string): value is TextAi => (TEXT_AIS as readonly string[]).includes(value);

export function textAiConfig(provider: TextAi, key: string | undefined, model: string | undefined): OwnAiConfig | null {
  const apiKey = key?.trim();
  if (!apiKey) return null;
  return { provider, apiKey, model: model?.trim().replace(/^models\//, "") || DEFAULT_TEXT_MODEL[provider] };
}

export const textAiFromEnv = (): OwnAiConfig | null => textAiConfig("anthropic", process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_MODEL);

function refusalOf(status: number, body: unknown): Extract<AiAnswer, { ok: false }> {
  const error = record(record(body).error);
  const codes = [...records(error.details).map((detail) => detail.reason), error.code, error.type, error.status];
  const code = codes.find((value): value is string => typeof value === "string" && SAFE_CODE.test(value));
  const detail = code ? `http ${status} ${code}` : `http ${status}`;
  if (status === 401 || code === "API_KEY_INVALID") return { ok: false, failure: "key", detail };
  if (status === 404) return { ok: false, failure: "model", detail };
  return { ok: false, failure: status === 429 || status >= 500 ? "unavailable" : "rejected", detail };
}

export async function askAi(config: AiConfig, request: AiRequest, fetcher: typeof fetch = fetch): Promise<AiAnswer> {
  if (config.provider === "openmapseo") return (await import("@/platform/hosted/providers")).askHostedText(request, fetcher);
  const provider = PROVIDERS[config.provider];
  try {
    const { url, headers, body } = provider.call(config, request);
    const response = await fetcher(url, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return refusalOf(response.status, await response.json().catch(() => null));
    const { text, stop, inputTokens, outputTokens } = provider.read(record(await response.json()));
    if (stop === "limit") return { ok: false, failure: "unavailable", detail: "cut at the token limit" };
    if (stop === "refused") return { ok: false, failure: "rejected", detail: "refused by the model" };
    if (!text) return { ok: false, failure: "unavailable", detail: "empty answer" };
    return { ok: true, text, inputTokens, outputTokens };
  } catch (error) {
    return { ok: false, failure: "unavailable", detail: error instanceof Error ? error.name : "network" };
  }
}
