import { runCampaigns } from "@/features/campaigns/scheduler";
import { deleteUnusedClients } from "@/features/mcp-auth/store";
import { runTrackings } from "@/features/tracking/store";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler(async () => {
  const [campaigns, health, unusedOAuthClients] = await Promise.all([runCampaigns(), runTrackings(), deleteUnusedClients()]);
  return { campaigns, health, unusedOAuthClients };
});

export const GET = handler;
export const POST = handler;
