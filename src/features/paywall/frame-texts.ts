import "server-only";

import { getTranslations } from "next-intl/server";

import type { FrameTexts } from "./frame";

export async function frameTexts(): Promise<FrameTexts> {
  const t = await getTranslations("paywall");
  return { language: t("language"), signOut: t("signOut"), terms: t("termsLink"), privacy: t("privacyLink") };
}
