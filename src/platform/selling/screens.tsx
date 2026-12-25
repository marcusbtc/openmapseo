import "server-only";

import Link from "next/link";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { chosenPlanText } from "@/features/access/chosen-plan";
import { isBillingOn } from "@/features/billing/mode";
import { PURCHASE_PATH } from "@/features/billing/purchase";
import { CHOSEN_PACK_COOKIE } from "@/features/paywall/chosen-pack";
import { parseLocale } from "@/platform/i18n/locale";

export { regularPriceTemplate } from "@/features/billing/discount-note";

export async function chosenOfferText(pack: string | undefined): Promise<string | null> {
  if (!isBillingOn()) return null;
  const [t, locale, saved] = await Promise.all([getTranslations("acesso"), getLocale(), cookies()]);
  return chosenPlanText(pack ?? saved.get(CHOSEN_PACK_COOKIE)?.value, parseLocale(locale), (key, values) => t(key, values));
}

export async function LockedExtension(): Promise<ReactNode> {
  const t = await getTranslations("app.extension");
  return (
    <section className="oml-card cx-extension-install" aria-labelledby="extension-locked-title">
      <h2 className="oml-h2" id="extension-locked-title">
        {t("lockedTitle")}
      </h2>
      <p className="oml-p">{t("lockedLede")}</p>
      <Link className="oml-btn" href={PURCHASE_PATH}>
        {t("lockedButton")}
      </Link>
    </section>
  );
}
