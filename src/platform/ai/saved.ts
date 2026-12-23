import "server-only";

import { activeProvider, readIntegration } from "@/platform/config";

import { geminiImageConfig, geminiImageFromEnv, type GeminiImageConfig } from "./image";
import { isTextAi, textAiConfig, textAiFromEnv, type AiConfig } from "./text";

export async function textAi(): Promise<AiConfig | null> {
  const saved = await activeProvider("ai");
  const config = saved && isTextAi(saved.id) ? textAiConfig(saved.id, saved.values.apiKey, saved.values.model) : null;
  return config ?? textAiFromEnv();
}

export async function imageAi(): Promise<GeminiImageConfig | null> {
  const saved = await readIntegration("ai", "gemini");
  return geminiImageConfig(saved?.apiKey, process.env.GEMINI_IMAGE_MODEL) ?? geminiImageFromEnv();
}
