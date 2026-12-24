import { PRIVATE_HEADERS, gridPdfResponse } from "@/features/grid/share/share-response";
import { gridByToken } from "@/features/grid/share/share-store";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const shared = await gridByToken((await params).token);
  if (!shared) return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
  return gridPdfResponse(shared);
}
