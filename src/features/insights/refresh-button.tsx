"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";

import { refreshInsightsAction } from "./actions";
import { useAnswer } from "@/ui/state/use-work";

export function RefreshButton({ business, first = false }: { business: string; first?: boolean }) {
  const t = useTranslations("app.insightsPerfil");
  const [result, refresh, pending] = useAnswer(refreshInsightsAction, null);
  useEffect(() => {
    if (!result) return;
    if (result.error) toast.error(t(`errors.${result.error}`));
    else toast.success(t("refreshed"));
  }, [result, t]);
  return (
    <form action={refresh}>
      <input type="hidden" name="business" value={business} />
      <button type="submit" className="oml-btn ins-refresh" disabled={pending} aria-busy={pending || undefined}>
        <RefreshCw size={16} aria-hidden="true" />
        {pending ? t("refreshing") : t(first ? "refreshFirst" : "refresh")}
      </button>
    </form>
  );
}
