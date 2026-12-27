import { preflight, publicJson } from "@/features/mcp-auth/http";
import { oauthBase } from "@/features/mcp-auth/base";
import { mcpResource, protectedResourceMetadata } from "@/platform/auth/agents/metadata";
import { MCP_PATH } from "@/platform/auth/agents/paths";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const base = await oauthBase(request);
  const suffix = `/${((await params).path ?? []).join("/")}`;
  if (suffix === "/") return publicJson(protectedResourceMetadata(base, base));
  if (suffix === MCP_PATH) return publicJson(protectedResourceMetadata(base, mcpResource(base)));
  return Response.json({ error: "not_found" }, { status: 404 });
}

export function OPTIONS() {
  return preflight();
}
