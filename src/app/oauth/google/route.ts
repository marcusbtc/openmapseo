import type { NextRequest } from "next/server";

import { startAgentGoogleConnect } from "@/features/mcp-auth/google-connect";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return startAgentGoogleConnect(request);
}
