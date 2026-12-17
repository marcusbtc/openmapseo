import { getLocale, getTranslations } from "next-intl/server";

import { DiscountNote } from "@/features/billing/discount-note";
import { entryCents, entryPrice, packPrice } from "@/features/billing/fee-text";
import { isBillingOn } from "@/features/billing/mode";
import { OfferCards } from "@/features/site/offer-cards";

export async function Plans({ titulo = "h2", links = true }: { titulo?: "h1" | "h2"; links?: boolean }) {
  const t = await getTranslations("site.plans");
  const locale = await getLocale();
  const first = packPrice({ usdCents: entryCents() }, locale);
  const from = await entryPrice();
  const Title = titulo;
  return (
    <section className="plans" id="packs" aria-labelledby="planos-titulo">
      <div className="plans-top">
        {titulo === "h2" ? <span className="plans-kicker">{t("kicker")}</span> : null}
        <Title id="planos-titulo">
          {t("title", { price: first.price })} <span className="plans-calm">{t("titleQuiet")}</span> {t("titleEnd")}
        </Title>
        <p className="plans-lede">{t("lede")}</p>
        {isBillingOn() ? (
          <p className="plans-lede" data-paywall-note>
            {t("paywall", { from })}
          </p>
        ) : null}
        <DiscountNote className="plans-lede" />
      </div>
      <OfferCards links={links} />
    </section>
  );
}
