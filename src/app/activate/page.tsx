import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { ActivationApiContent } from "@/features/account-api/content";
import { discountNoteText } from "@/features/billing/discount-note";
import { PAY_AS_YOU_GO, chosenOffer } from "@/features/billing/offer";
import { payAction } from "@/features/billing/pricing-actions";
import { purchaseReturnQuery, purchaseView, readSessionId, readStartedAt } from "@/features/billing/purchase";
import { feePercent } from "@/features/billing/stripe/fee";
import { stripeKeyFromEnv } from "@/features/billing/stripe/key";
import { creditedForSession } from "@/features/billing/stripe/subscription-store";
import { usd } from "@/features/billing/usd";
import { CHOSEN_PACK_COOKIE } from "@/features/paywall/chosen-pack";
import { frameTexts } from "@/features/paywall/frame-texts";
import { PAYWALL_PATH } from "@/features/paywall/rule";
import { PaywallPending, PaywallScreen, type PaywallNotice } from "@/features/paywall/screen";
import { accountLocked, firstScreenPath } from "@/features/paywall/store";
import { userHasPermission } from "@/features/team/scope";
import { signedInUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";

type Search = Record<string, string | string[] | undefined>;
type Translate = (key: string, values?: Record<string, string | number>) => string;

const ERROR_NOTICES: Record<string, PaywallNotice> = { papel: "roleError", assinatura: "subscribed", valor: "amount" };

function noticeOf(query: Search, purchase: "missing" | "unknown"): PaywallNotice | null {
  if (query.erro) return ERROR_NOTICES[String(query.erro)] ?? "failed";
  if (query.canceled) return "canceled";
  return purchase === "unknown" ? "unknown" : null;
}

export default async function ActivatePage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await signedInUser();
  if (!user) redirect("/login");
  const query = await searchParams;
  const sessionId = readSessionId(query.session);
  const startedAt = readStartedAt(query.at);
  const returnQuery = sessionId ? purchaseReturnQuery(sessionId, startedAt) : null;
  if (!(await accountLocked(user.accountId))) redirect(returnQuery ? `/app/purchase?${returnQuery}` : await firstScreenPath(user.accountId));

  const [t, offerT, frame, locale, discountNote, credited, manages] = await Promise.all([
    getTranslations("paywall"),
    getTranslations("offer"),
    frameTexts(),
    getLocale(),
    discountNoteText(),
    sessionId ? creditedForSession(db, sessionId) : null,
    userHasPermission(user.id, "gerirConta"),
  ]);
  const now = new Date().getTime();
  const translate = t as unknown as Translate;
  const chosen = chosenOffer((await cookies()).get(CHOSEN_PACK_COOKIE)?.value ?? "");
  const purchase = purchaseView({ sessionId, accountId: user.accountId, credited, balance: 0, startedAt, now });
  if (purchase.state === "pending") return <PaywallPending t={translate} frame={frame} refreshHref={`${PAYWALL_PATH}?${returnQuery}`} />;

  return (
    <PaywallScreen
      t={translate}
      offerT={offerT as unknown as Translate}
      frame={frame}
      locale={locale}
      email={user.email}
      chosen={chosen}
      noticeValues={{ min: usd(PAY_AS_YOU_GO.minUsd * 100, locale), max: usd(PAY_AS_YOU_GO.maxUsd * 100, locale) }}
      feePercent={feePercent()}
      canPay={stripeKeyFromEnv().tipo === "pronta"}
      notice={noticeOf(query, purchase.state === "unknown" ? "unknown" : "missing")}
      discountNote={discountNote}
      payAction={payAction}
      agent={<ActivationApiContent accountId={user.accountId} canEdit={manages} now={now} />}
    />
  );
}
