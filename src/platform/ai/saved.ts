import "server-only";

import { activeProvider, readIntegration } from "@/platform/config";
import { hostedState, usesHosted } from "@/platform/hosted/state";

import { geminiImageConfig, geminiImageFromEnv, type GeminiImageConfig } from "./image";
import { isTextAi, textAiConfig, textAiFromEnv, type AiConfig, type OwnAiConfig } from "./text";

export async function ownTextAi(): Promise<OwnAiConfig | null> {
  const saved = await activeProvider("ai");
  const config = saved && isTextAi(saved.id) ? textAiConfig(saved.id, saved.values.apiKey, saved.values.model) : null;
  return config ?? textAiFromEnv();
}

export async function ownImageAi() {
  const saved = await readIntegration("ai", "gemini");
  return geminiImageConfig(saved?.apiKey, process.env.GEMINI_IMAGE_MODEL) ?? geminiImageFromEnv();
}

export async function textAi(): Promise<AiConfig | null> {
  if (!usesHosted("text")) return ownTextAi();
  return hostedState().link === "on" ? { provider: "openmapseo" } : null;
}

export async function imageAi(): Promise<GeminiImageConfig | null> {
  if (!usesHosted("image")) return ownImageAi();
  return hostedState().link === "on" ? { hosted: true } : null;
}
