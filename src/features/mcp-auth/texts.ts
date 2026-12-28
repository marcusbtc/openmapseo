import "server-only";

import { getTranslations } from "next-intl/server";

import type { OAuthFrameTexts } from "./frame";

export type Translate = { (key: string, values?: Record<string, string | number>): string; has: (key: string) => boolean };

export async function oauthTexts(): Promise<{ t: Translate; frame: OAuthFrameTexts }> {
  const t = (await getTranslations("mcpAuth")) as unknown as Translate;
  return { t, frame: { language: t("language"), terms: t("terms"), privacy: t("privacy") } };
}
