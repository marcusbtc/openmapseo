import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import { keywordVolumeCredits, keywordVolumeOn } from "@/features/keywords/store";

import type { SuggestConfig, SuggestTexts } from "./chips";
import { SUGGESTION_SOURCES, type Suggestion } from "./model";
import { keywordIdeasCredits, keywordIdeasOn, keywordSuggestions } from "./store";

const ERRORS = ["role", "no_profile", "no_city", "off", "empty", "limit", "provider", "local", "repeat", "balance", "ai"] as const;

export async function suggestTexts(aiCredits: number, volumeCredits: number): Promise<SuggestTexts> {
  const t = await getTranslations("app.suggestions");
  const raw = (key: string) => String(t.raw(key));
  return {
    title: t("title"),
    hint: t("hint"),
    empty: t("empty"),
    loading: t("loading"),
    searches: raw("searches"),
    below: raw("below"),
    volume: raw("volume"),
    volumeLow: t("volumeLow"),
    sources: Object.fromEntries(SUGGESTION_SOURCES.map((s) => [s, t(`sources.${s}`)])) as SuggestTexts["sources"],
    more: t("more", { n: aiCredits }),
    moreBusy: t("moreBusy"),
    addVolume: t("addVolume", { n: volumeCredits }),
    addVolumeBusy: t("addVolumeBusy"),
    volumeDone: { free: t("volumeDone", { credits: 0 }), charged: t("volumeDone", { credits: volumeCredits }) },
    ideasDone: { free: t("ideasDone", { n: "{n}", credits: 0 }), charged: t("ideasDone", { n: "{n}", credits: aiCredits }) },
    errors: Object.fromEntries(ERRORS.map((code) => [code, t(`errors.${code}`)])),
  };
}

export async function suggestConfig(accountId: string, profileId: string | null, options: { initial?: Suggestion[]; fixed?: boolean; titleKey?: "title" | "listTitle" } = {}): Promise<SuggestConfig> {
  const aiCredits = keywordIdeasCredits();
  const volumeCredits = keywordVolumeCredits();
  const [texts, locale, view] = await Promise.all([
    suggestTexts(aiCredits, volumeCredits),
    getLocale(),
    options.initial || !profileId ? null : keywordSuggestions(accountId, profileId),
  ]);
  if (options.titleKey === "listTitle") texts.title = (await getTranslations("app.suggestions"))("listTitle");
  return {
    profileId,
    initial: options.initial ?? view?.suggestions ?? [],
    texts,
    aiCredits: (await keywordIdeasOn()) ? aiCredits : null,
    volumeCredits: keywordVolumeOn() ? volumeCredits : null,
    locale,
    fixed: options.fixed,
  };
}
