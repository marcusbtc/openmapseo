import type { getTranslations } from "next-intl/server";

import type { InsightsWithHistory } from "@/features/insights/history-store";

export type InsightsT = Awaited<ReturnType<typeof getTranslations<"app.insightsPerfil">>>;

export type InsightsView = { t: InsightsT; i: InsightsWithHistory; idioma: string; n: (x: number) => string; compare: boolean };
