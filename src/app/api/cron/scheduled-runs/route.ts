import { runDueAiSchedules } from "@/features/ai-overview/schedule-store";
import { runCampaigns } from "@/features/campaigns/scheduler";
import { refundInterruptedCharges } from "@/features/gbp/interrupted-charges";
import { deleteUnusedClients } from "@/features/mcp-auth/store";
import { runReviewAutoSync } from "@/features/reviews/auto-sync";
import { runTrackings } from "@/features/tracking/store";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler("scheduled-runs", async () => {
  const [campaigns, health, aiVisibility, unusedOAuthClients, reviews, interruptedCharges] = await Promise.all([runCampaigns(), runTrackings(), runDueAiSchedules(), deleteUnusedClients(), runReviewAutoSync(), refundInterruptedCharges()]);
  return { campaigns, health, aiVisibility, unusedOAuthClients, reviews, interruptedCharges };
});

export const GET = handler;
export const POST = handler;
