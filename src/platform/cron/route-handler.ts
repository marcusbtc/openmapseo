import { NextResponse } from "next/server";

import { safeEqual } from "@/platform/crypto/crypto";
import { reportJobError } from "@/platform/observability/jobs";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`);
}

export function cronHandler(job: string, run: () => Promise<object>) {
  return async (request: Request) => {
    if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const start = Date.now();
    try {
      const result = await run();
      return NextResponse.json({ ...result, timestamp: new Date().toISOString(), ms: Date.now() - start });
    } catch (error) {
      await reportJobError(job, error);
      return NextResponse.json({ error: "failed" }, { status: 500 });
    }
  };
}
