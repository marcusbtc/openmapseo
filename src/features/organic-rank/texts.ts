import type { getTranslations } from "next-intl/server";

export type RankTexts = Awaited<ReturnType<typeof getTranslations<"app.rankings">>>;

export const rowAnchor = (index: number) => `keyword-${index + 1}`;
