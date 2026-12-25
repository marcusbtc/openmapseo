import { getTranslations } from "next-intl/server";

import { readCreditFilter } from "@/features/credit-history/model";
import { creditMovementsCsv } from "@/features/credit-history/store";
import { can } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const scope = await currentScope();
  if (!scope) return new Response("Unauthorized", { status: 401 });
  if (!can(scope.papel, "gerirConta")) return new Response("Forbidden", { status: 403 });
  const filter = readCreditFilter(Object.fromEntries(new URL(req.url).searchParams));
  const t = await getTranslations("app.credits");
  const body = await creditMovementsCsv(
    scope.accountId,
    { type: filter.type, month: filter.month, timeZone: filter.timeZone },
    {
      header: { date: t("colDate"), type: t("colType"), what: t("colWhat"), profile: t("colProfile"), credits: t("colCredits"), balanceAfter: t("colBalance"), typeCode: t("colTypeCode") },
      label: (key) => t(`item.${key}`),
      type: (type) => t(`type.${type}`),
      account: t("noProfile"),
    },
  );
  const name = filter.month ? `credits-${filter.month}.csv` : `credits-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(`\uFEFF${body}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
