import { getTranslations } from "next-intl/server";

import { trackerCsv, trackerState } from "@/features/citation-tracker/store";
import { currentScope } from "@/features/team/scope";

export const dynamic = "force-dynamic";

export async function GET() {
  const scope = await currentScope();
  if (!scope) return new Response("Unauthorized", { status: 401 });
  const state = await trackerState(scope.accountId, undefined, { google: async () => null });
  if (!state || (scope.perfis && !scope.perfis.includes(state.profile.id))) return new Response("Not found", { status: 404 });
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
