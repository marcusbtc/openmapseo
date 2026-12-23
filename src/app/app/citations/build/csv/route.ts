import { getTranslations } from "next-intl/server";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import { requestedBusiness } from "@/features/businesses/scoped-business";
import { trackerCsv, trackerState } from "@/features/citation-tracker/store";
import { currentScope } from "@/features/team/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const scope = await currentScope();
  if (!scope) return new Response("Unauthorized", { status: 401 });
  const asked = await requestedBusiness(scope, new URL(req.url).searchParams.get(BUSINESS_PARAM) ?? undefined);
  const state = asked.state === "found" ? await trackerState(scope.accountId, asked.business.id, { google: async () => null }) : null;
  if (!state) return new Response("Not found", { status: 404 });
  const t = await getTranslations("app.citationTracker");
  const body = trackerCsv(state, {
    header: [t("colDirectory"), t("colStatus"), t("colListing"), t("colAdd"), t("colCheck"), t("colChecked"), t("colNotes")],
    status: (s) => t(`status.${s}`),
    recheck: (r) => t(`recheck.${r}`),
  });
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="citations-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
