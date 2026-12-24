import { CLIENT_VIEW, VIEW_PARAM } from "@/features/pre-analysis/address";
import { preAnalysisCopy } from "@/features/pre-analysis/copy";
import { savedPdf } from "@/features/pre-analysis/history";
import { savedPreAnalysis } from "@/features/pre-analysis/history-store";
import { documentBrand } from "@/features/reports/brand/brand";
import { currentScope } from "@/features/team/scope";
import { currentLanguage } from "@/platform/i18n/server";

export const dynamic = "force-dynamic";

const PRIVATE = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const scope = await currentScope();
  if (!scope) return new Response("Unauthorized", { status: 401, headers: PRIVATE });
  const [{ id }, copy] = await Promise.all([params, currentLanguage().then(preAnalysisCopy)]);
  const row = await savedPreAnalysis(scope.accountId, id);
  const file = row ? savedPdf(row, new URL(request.url).searchParams.get(VIEW_PARAM) === CLIENT_VIEW, await documentBrand(scope.accountId, copy.locale), copy) : null;
  if (!file) return new Response("Not found", { status: 404, headers: PRIVATE });
  return new Response(file.pdf as BodyInit, { headers: { ...PRIVATE, "content-type": "application/pdf", "content-disposition": `attachment; filename="${file.fileName}"` } });
}
