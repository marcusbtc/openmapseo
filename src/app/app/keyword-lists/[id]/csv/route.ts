import { getTranslations } from "next-intl/server";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import { requestedBusiness } from "@/features/businesses/scoped-business";
import { keywordListCsv } from "@/features/keyword-lists/model";
import { freeClusters, readKeywordList } from "@/features/keyword-lists/store";
import { currentScope } from "@/features/team/scope";

export const dynamic = "force-dynamic";

function fileName(name: string): string {
  const slug = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `keywords-${slug || "list"}.csv`;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const scope = await currentScope();
  if (!scope) return new Response("Unauthorized", { status: 401 });
  const query = new URL(req.url).searchParams;
  const open = await requestedBusiness(scope, query.get(BUSINESS_PARAM) ?? undefined);
  const list = open.state === "refused" ? null : await readKeywordList(scope.accountId, (await params).id, open.state === "found" ? open.business.id : null, scope.perfis);
  if (!list) return new Response("Not found", { status: 404 });
  const t = await getTranslations("app.keywordLists");
  const useAi = query.get("groups") === "ai" && list.aiClusters !== null;
  const clusters = useAi && list.aiClusters ? list.aiClusters.clusters : freeClusters(list);
  const groups = new Map(clusters.flatMap((c) => c.keywords.map((k) => [k, { cluster: c.name || t("clusterOther"), intent: c.intent }] as const)));
  const body = keywordListCsv(list.items, groups, { keyword: t("colKeyword"), volume: t("colVolume"), cpc: t("colCpc"), cluster: t("colCluster"), intent: t("colIntent") }, (intent) => t(`intents.${intent}`));
  return new Response(`\uFEFF${body}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${fileName(list.name)}"`, "cache-control": "no-store" },
  });
}
