import { Check } from "lucide-react";
import Link from "@/features/site/local-link";
import { getLocale, getTranslations } from "next-intl/server";

import { entryCents, packPrice, pricePerCredit } from "@/features/billing/fee-text";
import { MONTHLY_PLANS, PAY_AS_YOU_GO, paygCredits } from "@/features/billing/offer";
import { activeDiscount } from "@/features/billing/discount";
import { CLAIM_GRID_SIDE, gridsPerMonth } from "@/features/site/price-claims";
import { signupHref } from "@/features/paywall/chosen-pack";

type Translate = (key: string, values?: Record<string, string | number>) => string;

function gridsLine(t: Translate, credits: number, discount: ReturnType<typeof activeDiscount>): string {
  const grids = gridsPerMonth(credits, discount);
  return grids.launch === null
    ? t("gridsMonth", { count: grids.regular, size: CLAIM_GRID_SIDE })
    : t("gridsMonthLaunch", { count: grids.regular, launch: grids.launch, size: CLAIM_GRID_SIDE });
}

export async function OfferCards({ highlight = MONTHLY_PLANS[0].id, links = true }: { highlight?: string; links?: boolean }) {
  const t = await getTranslations("site.plans");
  const locale = await getLocale();
  const discount = activeDiscount(new Date());
  const payg = packPrice({ usdCents: entryCents() }, locale);
  return (
    <div className="plans-cards plans-packs" data-offer-cards>
      {MONTHLY_PLANS.map((plan) => {
        const price = packPrice(plan, locale);
        return (
          <article key={plan.id} className="plan" data-pack={plan.id} data-highlight={plan.id === highlight ? "true" : "false"}>
            <span className="plans-kicker">{t("kickerPlan")}</span>
            <div className="plan-name">
              <span>{t("planName", { credits: plan.credits })}</span>
              <span className="plan-price">
                <span>{price.price}</span>
                <span data-fee-total>{price.percent > 0 ? t("planFee", { percent: price.percent, total: price.total }) : t("planPrice")}</span>
              </span>
            </div>
            <hr />
            <ul>
              <li>
                <Check size={16} aria-hidden="true" />
                {t("perCredit", { price: pricePerCredit(plan, locale) })}
              </li>
              <li>
                <Check size={16} aria-hidden="true" />
                {gridsLine(t as unknown as Translate, plan.credits, discount)}
              </li>
              <li>
                <Check size={16} aria-hidden="true" />
                {t("addUp")}
              </li>
              <li>
                <Check size={16} aria-hidden="true" />
                {t("cancelAnyTime")}
              </li>
            </ul>
            {links ? (
              <Link className="plan-cta" href={signupHref(plan.id)}>
                {t("choosePlan")}
              </Link>
            ) : null}
          </article>
        );
      })}
      <article className="plan" data-pack={PAY_AS_YOU_GO.id} data-highlight={highlight === PAY_AS_YOU_GO.id ? "true" : "false"}>
        <span className="plans-kicker">{t("kickerPayg")}</span>
        <div className="plan-name">
          <span>{t("paygName")}</span>
          <span className="plan-price">
            <span>{payg.price}</span>
            <span data-fee-total>{payg.percent > 0 ? t("paygFee", { percent: payg.percent, total: payg.total }) : t("paygPrice")}</span>
          </span>
        </div>
        <hr />
        <ul>
          <li>
            <Check size={16} aria-hidden="true" />
            {t("perCredit", { price: pricePerCredit(PAY_AS_YOU_GO.rate, locale) })}
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            {t("paygCredits", { credits: paygCredits(PAY_AS_YOU_GO.minUsd), price: payg.price })}
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            {t("onePayment")}
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            {t("noExpiry")}
          </li>
        </ul>
        {links ? (
          <Link className="plan-cta" href={signupHref(PAY_AS_YOU_GO.id)}>
            {t("choosePayg")}
          </Link>
        ) : null}
      </article>
    </div>
  );
}
