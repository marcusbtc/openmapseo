import { PRIVATE_HEADERS, gridPdfResponse } from "@/features/grid/share/share-response";
import { accountGrid } from "@/features/grid/share/share-store";
import { canViewProfile } from "@/features/team/scope";
import { sessionUser } from "@/platform/auth/session";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await sessionUser();
  if (!user?.accountId) return new Response(null, { status: 303, headers: { ...PRIVATE_HEADERS, location: "/login" } });
  const grid = await accountGrid(user.accountId, (await params).id);
  if (!grid || !(await canViewProfile(grid.profileId))) return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
  return gridPdfResponse(grid);
}
