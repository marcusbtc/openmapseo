import { proposalTranslator } from "@/features/proposals/copy";
import { proposalFileName, proposalPdf } from "@/features/proposals/pdf";
import { proposalByToken } from "@/features/proposals/store";

export const dynamic = "force-dynamic";

const PRIVATE = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await proposalByToken(token);
  if (!found) return new Response("Not found", { status: 404, headers: PRIVATE });
  const pdf = proposalPdf({ prospectName: found.row.prospectName, findings: found.findings, offer: found.offer, createdAt: found.row.createdAt }, found.brand, proposalTranslator(found.language), found.language);
  return new Response(pdf as BodyInit, { headers: { ...PRIVATE, "content-type": "application/pdf", "content-disposition": `inline; filename="${proposalFileName(found.row.prospectName)}.pdf"` } });
}
