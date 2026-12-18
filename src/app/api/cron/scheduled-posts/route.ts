import { runDuePosts } from "@/features/posts/scheduler";
import { retryDue } from "@/features/webhooks/store";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler(async () => ({ ...(await runDuePosts()), webhooks: await retryDue() }));

export const GET = handler;
export const POST = handler;
