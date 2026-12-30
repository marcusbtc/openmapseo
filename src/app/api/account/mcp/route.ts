import { answerMcp, refuseMcpStream } from "@/features/mcp-auth/mcp-endpoint";
import { MCP_PATH } from "@/platform/auth/agents/paths";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return answerMcp(request, MCP_PATH, new URL(request.url).searchParams.get("tools"));
}

export function GET() {
  return refuseMcpStream();
}
