import "server-only";

import { readAccountPreferences } from "@/features/alerts/service";
import { forwardEvent } from "@/features/webhooks/alerts-bridge";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { translator } from "@/platform/i18n/translator";

import { readSummary } from "./model";

export async function announceRunFinished(accountId: string, notice: { campaignId: string; profileId: string; slotAt: Date }): Promise<void> {
  const [campaign, profile, preferences, base] = await Promise.all([
    db.gridCampaign.findFirst({ where: { id: notice.campaignId, accountId }, select: { lastSummaryJson: true } }),
    db.googleProfile.findFirst({ where: { id: notice.profileId, accountId }, select: { name: true } }),
    readAccountPreferences(accountId),
    publicUrl().catch(() => ""),
  ]);
  const summary = readSummary(campaign?.lastSummaryJson ?? null);
  const t = translator(preferences.language, "alertas");
  const title = t("runFinished", { name: profile?.name ?? "", done: summary?.done ?? 0, grids: summary?.grids ?? 0 });
  const lines = summary?.average !== null && summary?.average !== undefined ? [t("runFinishedAverage", { average: summary.average })] : [];
  await forwardEvent(accountId, "run.finished", `${notice.campaignId}:${notice.slotAt.getTime().toString(36)}`, {
    title,
    lines,
    link: base ? `${base}/app/campaigns` : null,
    profileId: notice.profileId,
    data: { campaignId: notice.campaignId, slotAt: notice.slotAt.toISOString(), summary },
  });
}
