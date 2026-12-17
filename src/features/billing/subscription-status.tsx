import { manageSubscriptionAction } from "./pricing-actions";
import { usd } from "./usd";
import { planById } from "./offer";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type SubscriptionView = { planId: string | null; credits: number | null; status: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: Date | null };

const PAYMENT_PROBLEM = new Set(["past_due", "unpaid", "incomplete"]);

const ENDED = new Set(["canceled", "incomplete_expired"]);

export function SubscriptionStatus({ t, locale, subscription, look, canManage }: { t: Translate; locale: string; subscription: SubscriptionView; look: "app" | "site"; canManage: boolean }) {
  const small = look === "app" ? "oml-s" : "s";
  const strong = look === "app" ? "oml-h3" : "h4";
  const button = look === "app" ? "oml-btn2" : "btn2";
  const plan = subscription.planId ? planById(subscription.planId) : null;
  const credits = subscription.credits ?? plan?.credits ?? 0;
  const date = subscription.currentPeriodEnd ? new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(subscription.currentPeriodEnd) : "";
  const line = ENDED.has(subscription.status)
    ? t("planEnded", { date })
    : PAYMENT_PROBLEM.has(subscription.status)
      ? t("planPaused")
      : subscription.cancelAtPeriodEnd
        ? t("planEnds", { date })
        : t("planRenews", { credits, date });
  return (
    <div className="offer-current" data-subscription={subscription.status}>
      <p className={strong}>{plan ? t("yourPlanPrice", { price: usd(plan.usdCents, locale) }) : t("yourPlan")}</p>
      <p className={small}>{line}</p>
      {canManage ? (
        <form action={manageSubscriptionAction}>
          <button type="submit" className={button}>
            {t("manage")}
          </button>
        </form>
      ) : null}
    </div>
  );
}
