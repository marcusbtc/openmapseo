import { runDueAiSchedules } from "@/features/ai-overview/schedule-store";
import { runCampaigns } from "@/features/campaigns/scheduler";
import { refundInterruptedCharges } from "@/features/gbp/interrupted-charges";
import { deleteUnusedClients } from "@/features/mcp-auth/store";
import { fetchAndAnswerReviews } from "@/features/reviews/auto-reply/auto-reply-run";
import { runTrackings } from "@/features/tracking/store";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler("scheduled-runs", async () => {
  const [campaigns, health, aiVisibility, unusedOAuthClients, { reviews, autoReplies }, interruptedCharges] = await Promise.all([runCampaigns(), runTrackings(), runDueAiSchedules(), deleteUnusedClients(), fetchAndAnswerReviews(), refundInterruptedCharges()]);
  return { campaigns, health, aiVisibility, unusedOAuthClients, reviews, autoReplies, interruptedCharges };
});

export const GET = handler;
export const POST = handler;
