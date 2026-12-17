import { NextResponse } from "next/server";

import { executeRequest } from "@/features/extension/connect";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ action: string }> };

function withCors(response: NextResponse) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function GET(req: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  const result = await executeRequest("GET", action, req);
  return withCors(NextResponse.json(result.body, { status: result.status }));
}

export async function POST(req: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  const result = await executeRequest("POST", action, req);
  return withCors(NextResponse.json(result.body, { status: result.status }));
}
