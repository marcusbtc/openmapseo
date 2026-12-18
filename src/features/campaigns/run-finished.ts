import "server-only";

import { readAccountPreferences } from "@/features/alerts/service";
import { forwardEvent } from "@/features/webhooks/alerts-bridge";
import { runFinishedContent } from "@/features/webhooks/payload";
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
  const content = runFinishedContent(
    { name: profile?.name ?? "", campaignId: notice.campaignId, profileId: notice.profileId, slotAt: notice.slotAt, summary: readSummary(campaign?.lastSummaryJson ?? null), base },
    translator(preferences.language, "alertas"),
  );
  await forwardEvent(accountId, "run.finished", `${notice.campaignId}:${notice.slotAt.getTime().toString(36)}`, content);
}
