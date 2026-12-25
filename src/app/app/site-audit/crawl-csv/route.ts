import { getTranslations } from "next-intl/server";

import { crawlCsv } from "@/features/site-crawl/csv";
import { crawlDetail } from "@/features/site-crawl/store";
import { currentScope } from "@/features/team/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const scope = await currentScope();
  if (!scope) return new Response("Unauthorized", { status: 401 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const crawl = await crawlDetail(scope.accountId, id.slice(0, 64));
  if (!crawl || (scope.profiles && !scope.profiles.includes(crawl.profileId))) return new Response("Not found", { status: 404 });
  const t = await getTranslations("app.siteCrawl");
  const body = crawlCsv(crawl.summary?.issues ?? [], {
    header: [t("colSeverity"), t("colIssue"), t("colPage"), t("colDetail")],
    severity: { high: t("severity.high"), medium: t("severity.medium"), low: t("severity.low") },
    issue: (code) => t(`issue.${code}`),
    site: t("wholeSite"),
  });
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="site-crawl-${crawl.createdAt.toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
