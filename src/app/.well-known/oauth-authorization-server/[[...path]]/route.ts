import { preflight, publicJson } from "@/features/mcp-auth/http";
import { oauthBase } from "@/features/mcp-auth/base";
import { authorizationServerMetadata } from "@/platform/auth/agents/metadata";
import { AUTH_BASE_PATH } from "@/platform/auth/better-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const suffix = `/${((await params).path ?? []).join("/")}`;
  if (suffix !== "/" && suffix !== AUTH_BASE_PATH) return Response.json({ error: "not_found" }, { status: 404 });
  return publicJson(authorizationServerMetadata(await oauthBase(request)));
}

export function OPTIONS() {
  return preflight();
}
