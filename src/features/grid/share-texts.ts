import "server-only";

import { getTranslations } from "next-intl/server";

import { SHARE_TEXT_KEYS, type ShareTexts } from "./share-model";

export async function shareTexts(locale: string): Promise<ShareTexts> {
  const t = await getTranslations({ locale, namespace: "app.gridShare" });
  return Object.fromEntries(SHARE_TEXT_KEYS.map((key) => [key, String(t.raw(key))])) as ShareTexts;
}
