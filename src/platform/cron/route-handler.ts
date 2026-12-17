import { NextResponse } from "next/server";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret") === secret) return true;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export function cronHandler(run: () => Promise<object>) {
  return async (request: Request) => {
    if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const start = Date.now();
    const result = await run();
    return NextResponse.json({ ...result, timestamp: new Date().toISOString(), ms: Date.now() - start });
  };
}
