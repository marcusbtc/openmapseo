import { DIRECTORY_SET } from "@/features/account-api/agent-set/directory";
import { answerMcp, refuseMcpStream } from "@/features/mcp-auth/mcp-endpoint";
import { DIRECTORY_MCP_PATH } from "@/platform/auth/agents/paths";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return answerMcp(request, DIRECTORY_MCP_PATH, DIRECTORY_SET);
}

export function GET() {
  return refuseMcpStream();
}
