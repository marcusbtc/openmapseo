import { useTranslations } from "next-intl";
import Link from "next/link";

export const BUSINESS_LIST_HREF = "/app/connections/businesses";

export type BusinessUse = { listed: number; inUse: number };

export function notInUseCount(use: BusinessUse): number {
  return Math.max(0, use.listed - use.inUse);
}

export function NotInUseNotice({ use, href = BUSINESS_LIST_HREF, inline = false }: { use: BusinessUse; href?: string; inline?: boolean }) {
  const t = useTranslations("app.empresas");
  const notInUse = notInUseCount(use);
  if (notInUse === 0) return null;
  return (
    <p className={inline ? "oml-notice oml-inline" : "oml-notice"} data-businesses="not-in-use">
      <span>
        {t("notInUse", { total: use.listed, notInUse })} <Link href={href}>{t("chooseToUse")}</Link>
      </span>
    </p>
  );
}
