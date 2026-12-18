import { watchAll } from "@/features/alerts/service";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler("profile-alerts", watchAll);

export const GET = handler;
export const POST = handler;
