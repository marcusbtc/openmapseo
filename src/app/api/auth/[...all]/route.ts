import { authHandler } from "@/features/mcp-auth/endpoints";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return authHandler(request);
}

export function POST(request: Request) {
  return authHandler(request);
}
