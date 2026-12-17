import { getLocale, getTranslations } from "next-intl/server";

import { Prose } from "@/demo/components/prose";
import { entryCents, packPrice } from "@/features/billing/fee-text";
import { emailLink, privacyContact, LEGAL_UPDATED_AT, REFUND_DAYS } from "@/features/site/legal";

export async function LegalPage({ which }: { which: "privacy" | "terms" }) {
  const t = await getTranslations("site.legal");
  const locale = await getLocale();
  const date = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "long" }).format(new Date(LEGAL_UPDATED_AT));
  const address = privacyContact();
  const email = address ? emailLink(address) : t("noEmail");
  const first = packPrice({ usdCents: entryCents() }, locale);
  const fee = first.percent > 0 ? t("terms.fee", { percent: first.percent, price: first.price, total: first.total }) : "";
  const feeRefund = first.percent > 0 ? t("terms.feeRefund", { percent: first.percent }) : "";
  return (
    <article className="article">
      <h1 className="h1">{t(`${which}.title`)}</h1>
      <p className="p">{t(`${which}.lede`)}</p>
      <p className="s">{t(`${which}.updated`, { date })}</p>
      <Prose texto={t(`${which}.body`, { email, fee, feeRefund, days: REFUND_DAYS })} />
    </article>
  );
}
