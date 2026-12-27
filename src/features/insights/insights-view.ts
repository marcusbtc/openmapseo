import type { getTranslations } from "next-intl/server";

import type { StoredInsights } from "@/features/insights/history-store";

export type InsightsT = Awaited<ReturnType<typeof getTranslations<"app.insightsPerfil">>>;

export type InsightsView = { t: InsightsT; i: StoredInsights; language: string; n: (x: number) => string; compare: boolean };
