import { healthResponse } from "@/platform/db/live-db";
import { db } from "@/platform/db/db";

export const dynamic = "force-dynamic";

export function GET() {
  return healthResponse(() => db.$queryRaw`SELECT 1`);
}
