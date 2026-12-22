import Link from "next/link";
import type { ReactNode } from "react";

import type { OfferChoice } from "@/features/billing/offer";
import { OfferChoiceForms } from "@/features/billing/offer-choice";
import { PurchaseRefresh } from "@/features/billing/purchase-refresh";
import { sitePath } from "@/platform/public-site/links";

import { PaywallFrame, type FrameTexts } from "./frame";
import { PAYWALL_ACCOUNT_PATH } from "./rule";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type PaywallNotice = "canceled" | "failed" | "roleError" | "unknown" | "subscribed" | "amount";

const BAD_NOTICES: readonly PaywallNotice[] = ["failed", "roleError", "amount"];

export function PaywallScreen({
  t,
  offerT,
  frame,
  locale,
  email,
  chosen = null,
  noticeValues = {},
  feePercent,
  canPay,
  notice,
  discountNote = null,
  payAction,
  agent = null,
}: {
  t: Translate;
  offerT: Translate;
  frame: FrameTexts;
  locale: string;
  email: string;
  chosen?: OfferChoice | null;
  noticeValues?: Record<string, string | number>;
  feePercent: number;
  canPay: boolean;
  notice: PaywallNotice | null;
  discountNote?: string | null;
  payAction: (form: FormData) => Promise<void>;
  agent?: ReactNode;
}) {
  const demo = sitePath("/demo");
  const pricing = sitePath("/pricing");
  return (
    <PaywallFrame texts={frame}>
      <div className="oml-col pw-head">
        <h1 className="oml-h1 pw-title">{t("title")}</h1>
        <p className="oml-p pw-lede">{t("lede")}</p>
        {discountNote ? (
          <p className="oml-p pw-lede" data-discount-note>
            {discountNote}
          </p>
        ) : null}
      </div>
      {notice ? (
        <p className="oml-notice" data-tone={BAD_NOTICES.includes(notice) ? "bad" : "warn"} role="status">
          {t(notice, noticeValues)}
        </p>
      ) : null}
      {canPay ? null : (
        <p className="oml-notice" data-tone="warn" role="status">
          {t("unavailable")}
        </p>
      )}
      {canPay ? (
        <section className="oml-col" aria-label={offerT("title")}>
          <OfferChoiceForms t={offerT} locale={locale} feePercent={feePercent} chosen={chosen} payAction={payAction} look="app" />
          <p className="oml-s">{t("terms")}</p>
        </section>
      ) : null}
      {agent ? (
        <section className="oml-col" aria-labelledby="pw-agent">
          <h2 className="oml-h2" id="pw-agent">
            {t("agentTitle")}
          </h2>
          <p className="oml-p">{t("agentLede")}</p>
          {agent}
        </section>
      ) : null}
      <nav className="pw-links" aria-label={t("linksLabel")}>
        {demo ? (
          <Link className="oml-btn3 pw-link" href={demo}>
            {t("demo")}
          </Link>
        ) : null}
        {pricing ? (
          <Link prefetch={false} className="oml-btn3 pw-link" href={pricing}>
            {t("costs")}
          </Link>
        ) : null}
        <Link className="oml-btn3 pw-link" href={PAYWALL_ACCOUNT_PATH}>
          {t("account")}
        </Link>
        <span className="oml-s pw-who">{t("signedInAs", { email })}</span>
      </nav>
    </PaywallFrame>
  );
}

export function PaywallPending({ t, frame, refreshHref }: { t: Translate; frame: FrameTexts; refreshHref: string }) {
  return (
    <PaywallFrame texts={frame}>
      <div className="oml-col pw-head" data-purchase="pending">
        <h1 className="oml-h1 pw-title">{t("pendingTitle")}</h1>
        <p className="oml-p pw-lede" role="status">
          {t("pendingLede")}
        </p>
      </div>
      <PurchaseRefresh />
      <div className="oml-row">
        <Link className="oml-btn" href={refreshHref}>
          {t("refresh")}
        </Link>
      </div>
    </PaywallFrame>
  );
}
