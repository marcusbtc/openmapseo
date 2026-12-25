import { NextResponse } from "next/server";

import { executeRequest } from "@/features/extension/connect";
import type { ExtensionAnswer } from "@/features/extension/service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ action: string }> };

function withCors(response: NextResponse) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function answer({ status, body, retryAfter }: ExtensionAnswer) {
  const response = NextResponse.json(body, { status });
  if (retryAfter !== undefined) response.headers.set("Retry-After", String(retryAfter));
  return withCors(response);
}

export function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function GET(req: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  return answer(await executeRequest("GET", action, req));
}

export async function POST(req: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  return answer(await executeRequest("POST", action, req));
}
