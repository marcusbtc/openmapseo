import { authorizeEndpoint } from "@/features/mcp-auth/endpoints";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return authorizeEndpoint(request);
}
