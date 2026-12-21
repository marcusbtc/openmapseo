import type { Locale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import type { FeatureSlug } from "./resources";

export const ASKED_FEATURES = ["grid", "health", "citations", "review-inbox", "reports"] as const satisfies readonly FeatureSlug[];

const QUESTIONS = [1, 2, 3] as const;

export type FeatureQuestion = { q: string; a: string };

export function featureQuestions(slug: FeatureSlug, locale: Locale): FeatureQuestion[] {
  if (!(ASKED_FEATURES as readonly FeatureSlug[]).includes(slug)) return [];
  const t = translator(locale, `site.featureFaq.${slug}`);
  return QUESTIONS.map((number) => ({ q: t(`q${number}`), a: t(`a${number}`) }));
}
