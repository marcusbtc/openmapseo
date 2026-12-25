import { reportPdf } from "@/features/reports/monthly/monthly-pdf";
import { reportTranslator } from "@/features/reports/copy";
import { reportPath } from "@/features/reports/shared-report/lock";
import { reportUnlocked } from "@/features/reports/shared-report/lock-server";

import { reportByToken } from "@/features/reports/shared-report/load-shared";

export const dynamic = "force-dynamic";

const PRIVATE = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const finding = await reportByToken(token);
  if (!finding) return new Response("Not found", { status: 404, headers: PRIVATE });
  if (!(await reportUnlocked(finding.rel))) return new Response(null, { status: 303, headers: { ...PRIVATE, location: reportPath(token) } });
  const { dados: data, brand, language, hideNext } = finding;
  const pdf = reportPdf(data, brand, reportTranslator(language), language, { hideNext });
  const name = `${data.client.name}-${data.period}`.normalize("NFD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").toLowerCase();
  return new Response(pdf as BodyInit, {
    headers: {
      ...PRIVATE,
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${name || "report"}.pdf"`,
    },
  });
}
