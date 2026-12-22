"use client";

import { useTranslations } from "next-intl";

export function BetaBadge() {
  const t = useTranslations("app.nav");
  return <span className="cx-beta-badge">{t("betaBadge")}</span>;
}
