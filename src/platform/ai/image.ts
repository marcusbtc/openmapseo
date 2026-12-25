export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-3.1-flash-image";
export const IMAGE_ASPECT_RATIO = "4:3";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 60_000;
const BLOCK_REASONS = new Set(["SAFETY", "IMAGE_SAFETY", "PROHIBITED_CONTENT", "IMAGE_PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_RECITATION"]);

type OwnImageConfig = { apiKey: string; model: string };
export type GeminiImageConfig = OwnImageConfig | { hosted: true; apiKey?: undefined; model?: undefined };

export type ReferenceImage = { mimeType: string; bytes: Uint8Array };

export type ImageFailure = "blocked" | "rejected" | "unavailable" | "timeout";

export type GeminiImageAnswer =
  | { ok: true; bytes: Uint8Array; mimeType: "image/png" | "image/jpeg" | "image/webp"; imageTokens: number }
  | { ok: false; failure: ImageFailure; detail: string };

export function geminiImageConfig(key: string | undefined, model: string | undefined): OwnImageConfig | null {
  const apiKey = key?.trim();
  if (!apiKey) return null;
  return { apiKey, model: model?.trim() || DEFAULT_GEMINI_IMAGE_MODEL };
}

export const geminiImageFromEnv = (): OwnImageConfig | null => geminiImageConfig(process.env.GEMINI_API_KEY, process.env.GEMINI_IMAGE_MODEL);

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function imageType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}

function imageTokensOf(body: Record<string, unknown>): number {
  const usage = record(body.usageMetadata);
  const detail = list(usage?.candidatesTokensDetails).map(record).find((item) => item?.modality === "IMAGE");
  const value = detail?.tokenCount ?? usage?.candidatesTokenCount;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function readImageAnswer(raw: unknown): GeminiImageAnswer {
  const body = record(raw);
  if (!body) return { ok: false, failure: "unavailable", detail: "empty answer" };
  const blockReason = record(body.promptFeedback)?.blockReason;
  if (typeof blockReason === "string" && blockReason) return { ok: false, failure: "blocked", detail: `prompt ${blockReason}` };
  const candidate = record(list(body.candidates)[0]);
  const parts = list(record(candidate?.content)?.parts).map(record).filter((part) => part?.thought !== true);
  const inline = parts.map((part) => record(part?.inlineData) ?? record(part?.inline_data)).find((data) => typeof data?.data === "string" && data.data);
  if (!inline) {
    const finish = candidate?.finishReason;
    if (typeof finish === "string" && BLOCK_REASONS.has(finish)) return { ok: false, failure: "blocked", detail: `finish ${finish}` };
    return { ok: false, failure: "unavailable", detail: "no image" };
  }
  const bytes = new Uint8Array(Buffer.from(String(inline.data), "base64"));
  const mimeType = imageType(bytes);
  if (!mimeType) return { ok: false, failure: "unavailable", detail: "not an image" };
  return { ok: true, bytes, mimeType, imageTokens: imageTokensOf(body) };
}

function failureOf(status: number): ImageFailure {
  return status === 429 || status >= 500 ? "unavailable" : "rejected";
}

function promptParts(prompt: string, references: readonly ReferenceImage[]) {
  return [{ text: prompt }, ...references.map(({ mimeType, bytes }) => ({ inlineData: { mimeType, data: Buffer.from(bytes).toString("base64") } }))];
}

export async function generateImage(config: GeminiImageConfig, prompt: string, fetcher: typeof fetch = fetch, timeoutMs = TIMEOUT_MS, references: readonly ReferenceImage[] = []): Promise<GeminiImageAnswer> {
  if ("hosted" in config) return (await import("@/platform/hosted/providers")).askHostedImage(prompt, references, fetcher);
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetcher(`${ENDPOINT}/${encodeURIComponent(config.model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": config.apiKey, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: promptParts(prompt, references) }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: IMAGE_ASPECT_RATIO } } }),
      signal,
    });
    if (!response.ok) return { ok: false, failure: failureOf(response.status), detail: `http ${response.status}` };
    return readImageAnswer(await response.json());
  } catch (error) {
    if (signal.aborted) return { ok: false, failure: "timeout", detail: "timeout" };
    return { ok: false, failure: "unavailable", detail: error instanceof Error ? error.name : "network" };
  }
}
