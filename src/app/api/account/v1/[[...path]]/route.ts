import { answerAccountRequest } from "@/features/account-api/rest";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path?: string[] }> };

async function reply(request: Request, { params }: RouteContext) {
  const { path = [] } = await params;
  return answerAccountRequest(request, path);
}

export { reply as GET, reply as POST, reply as PUT, reply as PATCH, reply as DELETE };
