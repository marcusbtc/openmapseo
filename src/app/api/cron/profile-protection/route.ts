import { runProtectionChecks } from "@/features/profile-protection/service";
import { cronHandler } from "@/platform/cron/route-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const handler = cronHandler(() => runProtectionChecks());

export const GET = handler;
export const POST = handler;
