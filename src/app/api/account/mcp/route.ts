import { NextResponse } from "next/server";

import { handleMcpMessages, mcpError, MCP_AUTH_ERROR, MCP_PARSE_ERROR } from "@/features/account-api/mcp";
import { isRefusedVersion } from "@/features/account-api/mcp-stateless";
import { authenticateMcp } from "@/features/mcp-auth/mcp-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authentication = await authenticateMcp(request);
  if (!authentication.ok) return NextResponse.json(mcpError(null, MCP_AUTH_ERROR, authentication.message), { status: 401, headers: { "WWW-Authenticate": authentication.challenge } });
  const { context } = authentication;

  const payload: unknown = await request.json().catch(() => undefined);
  if (payload === undefined) return NextResponse.json(mcpError(null, MCP_PARSE_ERROR, "Invalid JSON."), { status: 400 });

  const replies = await handleMcpMessages(context, Array.isArray(payload) ? payload : [payload], new URL(request.url).searchParams.get("tools"));
  if (replies.length === 0) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(payload) ? replies : replies[0], { status: replies.some(isRefusedVersion) ? 400 : 200 });
}

export function GET() {
  return NextResponse.json(mcpError(null, -32000, "Use POST (MCP over HTTP, no SSE stream)."), { status: 405, headers: { Allow: "POST" } });
}
