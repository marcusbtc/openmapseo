import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { userIsAdmin } from "@/features/admin/admin-access";
import { discountNoteText } from "@/features/billing/discount-note";
import { isBillingOn } from "@/features/billing/mode";
import { PAY_AS_YOU_GO } from "@/features/billing/offer";
import { payAction } from "@/features/billing/pricing-actions";
import { purchaseReturnQuery, purchaseView, readSessionId, readStartedAt } from "@/features/billing/purchase";
import { OffersScreen, PurchaseScreen } from "@/features/billing/purchase-screen";
import { feePercent } from "@/features/billing/stripe/fee";
import { stripeKeyFromEnv } from "@/features/billing/stripe/key";
import { usd } from "@/features/billing/usd";
import { creditedForSession, currentSubscription } from "@/features/billing/stripe/subscription-store";
import { SubscriptionStatus } from "@/features/billing/subscription-status";
import { readBalance, spendsCredits } from "@/features/gbp/balance";
import { HostedCredits } from "@/features/hosted/credits";
import { userHasPermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";
import { freshHostedState } from "@/platform/hosted/account";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/billing/purchase.css";

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;
type Translate = (key: string, values?: Record<string, string | number>) => string;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function offersNotice(query: Search, t: Translate, offer: Translate, locale: string, subscribed: boolean): string | null {
  if (one(query.canceled)) return t("canceled");
  const error = one(query.erro);
  if (!error) return null;
  if (error === "assinatura") return offer("subscribedError");
  if (error === "valor") return offer("amountError", { min: usd(PAY_AS_YOU_GO.minUsd * 100, locale), max: usd(PAY_AS_YOU_GO.maxUsd * 100, locale) });
  if (error === "papel") return t("roleError");
  return subscribed ? offer("portalError") : t("failed");
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("purchase")) }, robots: { index: false, follow: false } };
}

async function WithoutCheckout() {
  if (spendsCredits()) return <HostedCredits state={await freshHostedState()} admin={await userIsAdmin()} />;
  const [t, credits] = await Promise.all([getTranslations("app.titles"), getTranslations("app.credits")]);
  return (
    <div className="oml-page">
      <PageHeader title={t("purchase")} lede={credits("free")} />
    </div>
  );
}

export default async function PurchasePage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  if (!isBillingOn()) return <WithoutCheckout />;
  const [query, t, offerT, locale, discountNote] = await Promise.all([searchParams, getTranslations("app.purchase"), getTranslations("offer"), getLocale(), discountNoteText()]);
  const sessionId = readSessionId(query.session);
  const startedAt = readStartedAt(query.at);
  const [credited, balance, profiles, subscription, manages] = await Promise.all([
    sessionId ? creditedForSession(db, sessionId) : null,
    readBalance(user.accountId),
    db.googleProfile.count({ where: { accountId: user.accountId, active: true } }),
    currentSubscription(db, user.accountId),
    userHasPermission(user.id, "gerirConta"),
  ]);
  const view = purchaseView({
    sessionId,
    accountId: user.accountId,
    credited,
    balance,
    startedAt,
    now: new Date().getTime(),
  });
  const translate = t as unknown as Translate;
  const offer = offerT as unknown as Translate;
  const plan = subscription ? <SubscriptionStatus t={offer} locale={locale} subscription={subscription} look="app" canManage={manages} /> : null;
  if (view.state === "missing") {
    return (
      <OffersScreen
        t={translate}
        offerT={offer}
        locale={locale}
        balance={balance}
        feePercent={feePercent()}
        canPay={stripeKeyFromEnv().tipo === "pronta"}
        canBuy={manages}
        notice={offersNotice(query, translate, offer, locale, Boolean(plan))}
        plan={plan}
        payAction={payAction}
        history={manages}
      />
    );
  }
  const refreshHref = `/app/purchase?${purchaseReturnQuery(sessionId ?? "", startedAt)}`;
  return <PurchaseScreen view={view} t={translate} refreshHref={refreshHref} firstRun={profiles === 0} discountNote={discountNote} plan={plan} history={manages} />;
}
