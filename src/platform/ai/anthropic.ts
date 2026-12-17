export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

const ENDPOINT = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const TIMEOUT_MS = 30_000;

export type AnthropicConfig = { apiKey: string; model: string };

export type AnthropicAnswer = { ok: true; text: string; inputTokens: number; outputTokens: number } | { ok: false; failure: "rejected" | "unavailable"; detail: string };

export function anthropicConfig(key: string | undefined, model: string | undefined): AnthropicConfig | null {
  const apiKey = key?.trim();
  if (!apiKey) return null;
  return { apiKey, model: model?.trim() || DEFAULT_ANTHROPIC_MODEL };
}

export const anthropicFromEnv = (): AnthropicConfig | null => anthropicConfig(process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_MODEL);

export function anthropicText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const content = (body as { content?: unknown }).content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => (block && typeof block === "object" && (block as { type?: unknown }).type === "text" ? String((block as { text?: unknown }).text ?? "") : ""))
    .join("")
    .trim();
}

function tokens(body: unknown, key: "input_tokens" | "output_tokens"): number {
  const usage = body && typeof body === "object" ? (body as { usage?: Record<string, unknown> }).usage : null;
  const value = usage ? usage[key] : null;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export async function askAnthropic(
  config: AnthropicConfig,
  request: { system: string; user: string; maxTokens: number },
  fetcher: typeof fetch = fetch,
): Promise<AnthropicAnswer> {
  try {
    const response = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "x-api-key": config.apiKey, "anthropic-version": API_VERSION, "content-type": "application/json" },
      body: JSON.stringify({ model: config.model, max_tokens: request.maxTokens, system: request.system, messages: [{ role: "user", content: request.user }], thinking: { type: "disabled" } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const failure = response.status === 429 || response.status >= 500 ? "unavailable" : "rejected";
      return { ok: false, failure, detail: `http ${response.status}` };
    }
    const body: unknown = await response.json();
    if (body && typeof body === "object" && (body as { stop_reason?: unknown }).stop_reason === "max_tokens") return { ok: false, failure: "unavailable", detail: "cut at the token limit" };
    const text = anthropicText(body);
    if (!text) return { ok: false, failure: "unavailable", detail: "empty answer" };
    return { ok: true, text, inputTokens: tokens(body, "input_tokens"), outputTokens: tokens(body, "output_tokens") };
  } catch (error) {
    return { ok: false, failure: "unavailable", detail: error instanceof Error ? error.name : "network" };
  }
}
