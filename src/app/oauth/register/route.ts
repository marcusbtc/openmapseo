import { aliasEndpoint, PLUGIN_PATHS } from "@/features/mcp-auth/endpoints";
import { preflight } from "@/features/mcp-auth/http";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return aliasEndpoint(request, PLUGIN_PATHS.register);
}

export function OPTIONS() {
  return preflight();
}
