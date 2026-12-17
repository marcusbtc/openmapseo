import type { NextRequest } from "next/server";

import { signInHandoff } from "@/features/mcp-auth/google-connect";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return signInHandoff(request);
}
