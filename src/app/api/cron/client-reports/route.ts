import { runScheduled } from "@/features/reports/monthly-store";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler(async () => {
  const run = await runScheduled();
  const count = run.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.estado]: (acc[r.estado] ?? 0) + 1 }), {});
  return { reports: count };
});

export const GET = handler;
export const POST = handler;
