import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { MONTHLY_PLANS, PAY_AS_YOU_GO } from "@/features/billing/offer";
import { OfferChoiceForms } from "@/features/billing/offer-choice";
import { payAction } from "@/features/billing/pricing-actions";
import { feePercent } from "@/features/billing/stripe/fee";
import { LIVE_SUBSCRIPTION_STATUSES, currentSubscription } from "@/features/billing/stripe/subscription-store";
import { SubscriptionStatus } from "@/features/billing/subscription-status";
import { usd } from "@/features/billing/usd";
import { Plans } from "@/features/site/plans";
import { GridDiscountNote } from "@/features/billing/discount-note";
import { withRegular } from "@/features/billing/discount-texts";
import { PRICE_TABLE, rowPrice } from "@/features/billing/price-table";
import { signedInUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";
import { stripeKeyFromEnv } from "@/features/billing/stripe/key";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { REFUND_DAYS } from "@/features/site/legal";
import Link from "@/features/site/local-link";

type Translate = (key: string, values?: Record<string, string | number>) => string;

const OFFER_ERRORS: Record<string, string> = { assinatura: "subscribedError", valor: "amountError" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ceu");
  const url = localizedCanonical("/pricing", await getLocale());
  const lede = t("precoLede", { count: MONTHLY_PLANS.length });
  return {
    title: t("precoTitle"),
    description: lede,
    alternates: { canonical: url, languages: languagesOf("/pricing") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/pricing", await getLocale(), { title: t("precoTitle"), description: lede }),
  };
}

export default async function PublicPricingPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string; canceled?: string; erro?: string }>;
}) {
  const ceu = await getTranslations("ceu");
  const t = await getTranslations("site");
  const offerT = (await getTranslations("offer")) as unknown as Translate;
  const discountText = (await getTranslations("discount")) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const locale = await getLocale();
  const query = await searchParams;
  const user = await signedInUser();
  const canPay = stripeKeyFromEnv().tipo === "pronta" && Boolean(user);
  const fee = feePercent();
  const latest = canPay && user ? await currentSubscription(db, user.accountId) : null;
  const subscription = latest && LIVE_SUBSCRIPTION_STATUSES.some((status) => status === latest.status) ? latest : null;
  const limits = { min: usd(PAY_AS_YOU_GO.minUsd * 100, locale), max: usd(PAY_AS_YOU_GO.maxUsd * 100, locale) };
  const notice = query.erro ? (OFFER_ERRORS[query.erro] ? offerT(OFFER_ERRORS[query.erro]!, limits) : t("pricing.failed")) : query.paid ? t("pricing.paid") : query.canceled ? t("pricing.cancelled") : null;
  return (
    <>
      {notice ? (
        <p className={`chip ${query.erro ? "bad" : "ok"}`} role="status">
          {notice}
        </p>
      ) : null}
      <Plans titulo="h1" links={!canPay} />
      <p className="s" data-refund-line>
        {t("pricing.refundLine", { days: REFUND_DAYS })} <Link href="/terms">{t("pricing.refundLink")}</Link>
      </p>
      {canPay ? (
        <section id="checkout" className="col packs-section" aria-labelledby="pacotes-titulo">
          <div className="page-top">
            <h2 className="h2" id="pacotes-titulo">
              {t("pricing.packsTitle")}
            </h2>
            <p className="p">{ceu("precoLede", { count: MONTHLY_PLANS.length })}</p>
          </div>
          <OfferChoiceForms
            t={offerT}
            locale={locale}
            feePercent={fee}
            chosen={null}
            payAction={payAction}
            look="site"
            heading="h3"
            current={subscription ? <SubscriptionStatus t={offerT} locale={locale} subscription={subscription} look="site" canManage /> : null}
          />
        </section>
      ) : null}
      <section className="card" aria-labelledby="custos-titulo">
        <h3 className="h3" id="custos-titulo">
          {t("pricing.costs")}
        </h3>
        <GridDiscountNote className="s" />
        <div className="table-scroll">
          <table className="t">
            <thead>
              <tr>
                <th scope="col">{t("pricing.run")}</th>
                <th scope="col">{t("pricing.creditsColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {PRICE_TABLE.map((row) => {
                const price = rowPrice(row);
                return (
                  <tr key={row.id}>
                    <th scope="row">{t(`costs.${row.id}`)}</th>
                    <td className="m">{withRegular(discountText, t("pricing.credits", { n: price.list }), price.list, price.regular)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
