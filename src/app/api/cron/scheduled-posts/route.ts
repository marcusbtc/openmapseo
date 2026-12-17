import { runDuePosts } from "@/features/posts/scheduler";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler(() => runDuePosts());

export const GET = handler;
export const POST = handler;
