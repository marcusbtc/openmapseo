import type { getTranslations } from "next-intl/server";

export type AiTexts = Awaited<ReturnType<typeof getTranslations<"app.aiOverview">>>;
