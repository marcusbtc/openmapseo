import { backfillInsightsHistory } from "@/features/insights/history-sync";
import { runScheduled } from "@/features/reports/monthly/monthly-store";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler("client-reports", async () => {
  const [run, insightsHistory] = await Promise.all([runScheduled(), backfillInsightsHistory()]);
  const count = run.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.estado]: (acc[r.estado] ?? 0) + 1 }), {});
  return { reports: count, insightsHistory };
});

export const GET = handler;
export const POST = handler;
