import Link from "next/link";
import type { ReactNode } from "react";

import { OfferChoiceForms } from "./offer-choice";
import { PurchaseRefresh } from "./purchase-refresh";
import { PURCHASE_PATH, type PurchaseView } from "./purchase";
import { sitePath } from "@/platform/public-site/links";
import { PageHeader } from "@/ui/app/page-header";

type Translate = (key: string, values?: Record<string, string | number>) => string;

type Shown = Exclude<PurchaseView, { state: "missing" }>;

const TITLE: Record<Shown["state"], string> = { done: "doneTitle", pending: "pendingTitle", unknown: "unknownTitle" };

export function OffersScreen({
  t,
  offerT,
  locale,
  balance,
  feePercent,
  canPay,
  canBuy = true,
  notice,
  plan,
  payAction,
  history = false,
}: {
  t: Translate;
  offerT: Translate;
  locale: string;
  balance: number;
  feePercent: number;
  canPay: boolean;
  canBuy?: boolean;
  notice: string | null;
  plan: ReactNode;
  payAction: (form: FormData) => Promise<void>;
  history?: boolean;
}) {
  const pricing = sitePath("/pricing");
  return (
    <div className="oml-page">
      <div className="purchase-column purchase-offers" data-purchase="offers">
        <PageHeader title={t("offersTitle")} lede={t("offersLede")} />
        {notice ? (
          <p className="oml-notice" data-tone="warn" role="status">
            {notice}
          </p>
        ) : null}
        <article className="oml-card">
          <p className="oml-k">{t("balance")}</p>
          <p className="oml-num purchase-number">{t("balanceValue", { n: balance })}</p>
          {history ? <HistoryLink t={t} /> : null}
        </article>
        {canPay && !canBuy ? (
          <p className="oml-notice" role="status" data-purchase="buyers-only">
            {t("buyersOnly")}
          </p>
        ) : canPay ? (
          <section className="oml-col" aria-label={offerT("title")}>
            <OfferChoiceForms t={offerT} locale={locale} feePercent={feePercent} chosen={null} payAction={payAction} look="app" current={plan} from="app" />
          </section>
        ) : (
          <p className="oml-notice" data-tone="warn" role="status">
            {t("unavailable")}
          </p>
        )}
        {pricing ? (
          <p className="oml-s">
            <Link prefetch={false} href={pricing}>{t("priceList")}</Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function HistoryLink({ t }: { t: Translate }) {
  return (
    <p className="oml-s">
      <Link href="/app/credits" data-credit-history="">
        {t("historyLink")}
      </Link>
    </p>
  );
}

export function PurchaseScreen({ view, t, refreshHref, firstRun = false, discountNote = null, plan = null, history = false }: { view: Shown; t: Translate; refreshHref: string; firstRun?: boolean; discountNote?: string | null; plan?: ReactNode; history?: boolean }) {
  const lede = view.state === "done" ? t("doneLede", { n: view.credits }) : t(view.state === "pending" ? "pendingLede" : "unknownLede");
  return (
    <div className="oml-page">
      <div className="purchase-column" data-purchase={view.state}>
        <PageHeader title={t(TITLE[view.state])} lede={<span role="status">{lede}</span>} />
        <section className="purchase-numbers" aria-label={t("section")}>
          {view.state === "done" ? (
            <article className="oml-card">
              <p className="oml-k">{t("bought")}</p>
              <p className="oml-num purchase-number">{t("boughtValue", { n: view.credits })}</p>
            </article>
          ) : null}
          <article className="oml-card">
            <p className="oml-k">{t("balance")}</p>
            <p className="oml-num purchase-number">{t("balanceValue", { n: view.balance })}</p>
            {history ? <HistoryLink t={t} /> : null}
          </article>
        </section>
        {view.state === "pending" ? <PurchaseRefresh /> : null}
        {plan ? <section className="oml-card">{plan}</section> : null}
        {view.state === "done" ? <p className="oml-s">{t("receipt")}</p> : null}
        {discountNote ? (
          <p className="oml-s" data-discount-note>
            {discountNote}
          </p>
        ) : null}
        <section className="oml-card" aria-labelledby="purchase-next">
          <h2 className="oml-h2" id="purchase-next">
            {t(view.state === "done" && firstRun ? "firstRunTitle" : "nextTitle")}
          </h2>
          <div className="purchase-actions">
            {view.state === "done" && firstRun ? (
              <Link className="oml-btn" href="/setup/business">
                {t("firstRun")}
              </Link>
            ) : view.state === "done" ? (
              <>
                <Link className="oml-btn" href="/app/grid">
                  {t("grid")}
                </Link>
                <Link className="oml-btn2" href="/app/health">
                  {t("health")}
                </Link>
              </>
            ) : (
              <Link className="oml-btn" href={refreshHref}>
                {t("refresh")}
              </Link>
            )}
            {view.state === "unknown" ? (
              <Link className="oml-btn2" href={PURCHASE_PATH}>
                {t("pricing")}
              </Link>
            ) : null}
            <Link className="oml-btn2" href="/app">
              {t("home")}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
