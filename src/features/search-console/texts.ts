import type { getTranslations } from "next-intl/server";

export type SearchConsoleTexts = Awaited<ReturnType<typeof getTranslations<"app.searchConsole">>>;
