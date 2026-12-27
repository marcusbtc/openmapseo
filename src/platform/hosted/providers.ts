import "server-only";

import type { AiAnswer, AiRequest } from "@/platform/ai/text";
import type { GeminiImageAnswer, ReferenceImage } from "@/platform/ai/image";

import { askHosted, isRecord, type HostedFailure } from "./request";
import { runIds } from "./runs";

const LOOKUP_TIMEOUT_MS = 45_000;
const LIVE_TIMEOUT_MS = 180_000;
const TEXT_TIMEOUT_MS = 90_000;
const IMAGE_TIMEOUT_MS = 150_000;
const HELD_TIMEOUT_MS = 9 * 60_000;
const HELD_ENDPOINT = /^serp\/google\/(?:maps|organic)\/task_post$/;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
const PHOTO_BYTES_MAX = 1_500_000;
const PHOTO_WIDTH = 1_536;

export type DataHints = { known?: readonly string[]; about?: readonly string[]; country?: string };
type DataCall = { endpoint: string; body: unknown; metodo?: "GET" | "POST"; hints?: DataHints };

const NO_RUN = "The credits of this read were not booked on openmapseo.com.";

const reasonOf = ({ code, kind }: HostedFailure) => (code === kind ? `openmapseo.com ${kind}` : `openmapseo.com ${code}`);

async function runHeader(): Promise<Record<string, string> | null> {
  const ids = await runIds();
  return ids.length ? { "x-gateway-run": ids.join(",") } : null;
}

function withHints(body: unknown, hints: DataHints | undefined): unknown {
  return hints && Array.isArray(body) ? body.map((task) => (isRecord(task) ? { ...task, ...hints } : task)) : body;
}

export async function askHostedData({ endpoint, body, metodo: method, hints }: DataCall, fetcher: typeof fetch): Promise<{ httpStatus: number; body: unknown }> {
  if (method === "GET") {
    const answer = await askHosted(`data/${endpoint}`, { timeoutMs: LOOKUP_TIMEOUT_MS, fetcher });
    if (answer.ok) return { httpStatus: 200, body: answer.body };
    throw new Error(reasonOf(answer.failure));
  }
  const headers = await runHeader();
  if (!headers) throw new Error(NO_RUN);
  const timeoutMs = HELD_ENDPOINT.test(endpoint) ? HELD_TIMEOUT_MS : LIVE_TIMEOUT_MS;
  const answer = await askHosted(`data/${endpoint}`, { method: "POST", body: withHints(body, hints), headers, timeoutMs, fetcher });
  if (answer.ok) return { httpStatus: 200, body: answer.body };
  throw new Error(reasonOf(answer.failure));
}

const REJECTED = new Set(["refused", "invalid_request", "run_required", "run_closed", "no_calls_left", "endpoint_not_covered"]);

export async function askHostedText({ system, user, maxTokens }: AiRequest, fetcher: typeof fetch): Promise<AiAnswer> {
  const headers = await runHeader();
  if (!headers) return { ok: false, failure: "unavailable", detail: NO_RUN };
  const answer = await askHosted("text", { method: "POST", body: { system, user, max_tokens: maxTokens }, headers, timeoutMs: TEXT_TIMEOUT_MS, fetcher });
  if (!answer.ok) {
    const { kind, code } = answer.failure;
    return { ok: false, failure: kind === "ended" || kind === "off" ? "key" : REJECTED.has(code) ? "rejected" : "unavailable", detail: reasonOf(answer.failure) };
  }
  const { text } = answer.body;
  return typeof text === "string" && text ? { ok: true, text, inputTokens: 0, outputTokens: 0 } : { ok: false, failure: "unavailable", detail: "empty answer" };
}

const imageTypeOf = (value: unknown) => IMAGE_TYPES.find((type) => type === value);

async function photoToSend({ mimeType, bytes }: ReferenceImage): Promise<{ mime_type: string; data: string }> {
  const photo = Buffer.from(bytes);
  if (photo.length <= PHOTO_BYTES_MAX && imageTypeOf(mimeType)) return { mime_type: mimeType, data: photo.toString("base64") };
  const { optimizeImageToWebp } = await import("@/platform/image-processing");
  const smaller = await optimizeImageToWebp(photo, { maxWidth: PHOTO_WIDTH });
  return { mime_type: smaller.mime, data: smaller.buffer.toString("base64") };
}

export async function askHostedImage(prompt: string, references: readonly ReferenceImage[], fetcher: typeof fetch): Promise<GeminiImageAnswer> {
  const photos = await Promise.all(references.map(photoToSend)).catch(() => null);
  if (!photos) return { ok: false, failure: "rejected", detail: "A reference photo cannot be read." };
  const headers = await runHeader();
  if (!headers) return { ok: false, failure: "unavailable", detail: NO_RUN };
  const answer = await askHosted("image", { method: "POST", body: { prompt, references: photos }, headers, timeoutMs: IMAGE_TIMEOUT_MS, fetcher });
  if (!answer.ok) {
    const { code } = answer.failure;
    return { ok: false, failure: code === "blocked" || code === "timeout" ? code : REJECTED.has(code) ? "rejected" : "unavailable", detail: reasonOf(answer.failure) };
  }
  const image = isRecord(answer.body.image) ? answer.body.image : {};
  const mimeType = imageTypeOf(image.mime_type);
  if (!mimeType || typeof image.data !== "string") return { ok: false, failure: "unavailable", detail: "no image" };
  return { ok: true, bytes: new Uint8Array(Buffer.from(image.data, "base64")), mimeType, imageTokens: 0 };
}
