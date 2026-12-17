import type { ReactNode } from "react";

import { MONTHLY_PLANS, PAY_AS_YOU_GO, type OfferChoice } from "./offer";
import { PaygField } from "./payg-field";
import { checkoutTotalCents, feeCents } from "./stripe/fee";
import { usd } from "./usd";

import "./offer.css";

type Translate = (key: string, values?: Record<string, string | number>) => string;

type Look = { card: string; heading: string; lede: string; small: string; main: string; other: string; input: string };

const LOOKS: Record<"app" | "site", Look> = {
  app: { card: "oml-card", heading: "oml-h2", lede: "oml-p", small: "oml-s", main: "oml-btn", other: "oml-btn2", input: "oml-in" },
  site: { card: "card", heading: "h3", lede: "p", small: "s", main: "btn", other: "btn2", input: "" },
};

export function OfferChoiceForms({
  t,
  locale,
  feePercent,
  chosen,
  payAction,
  look,
  heading = "h2",
  current = null,
  from = null,
}: {
  t: Translate;
  locale: string;
  feePercent: number;
  chosen: OfferChoice | null;
  payAction: (form: FormData) => Promise<void>;
  look: keyof typeof LOOKS;
  heading?: "h2" | "h3";
  current?: ReactNode;
  from?: "app" | null;
}) {
  const classes = LOOKS[look];
  const Heading = heading;
  const primary = current || chosen?.kind === "payg" ? "payg" : "plan";
  const selectedPlanId = chosen?.kind === "plan" ? chosen.plan.id : MONTHLY_PLANS[0].id;
  return (
    <div className="offer-pair" data-offer-choice>
      <section className={`${classes.card} offer-side`} aria-labelledby="offer-monthly" data-offer="plan">
        <Heading className={classes.heading} id="offer-monthly">
          {t("monthlyTitle")}
        </Heading>
        <p className={classes.lede}>{t("monthlyLede")}</p>
        {current ?? (
          <form action={payAction} className="offer-form">
            <input type="hidden" name="kind" value="plan" />
            {from ? <input type="hidden" name="from" value={from} /> : null}
            <fieldset className="offer-plans">
              <legend className={classes.small}>{t("monthlyChoose")}</legend>
              {MONTHLY_PLANS.map((plan) => {
                const fee = feeCents(plan.usdCents, feePercent);
                return (
                  <label key={plan.id} className="offer-plan" data-plan={plan.id}>
                    <input type="radio" name="plan" value={plan.id} defaultChecked={plan.id === selectedPlanId} />
                    <span className="offer-plan-text">
                      <span className="offer-plan-price">{t("perMonth", { price: usd(plan.usdCents, locale) })}</span>
                      <span>{t("planName", { credits: plan.credits })}</span>
                      {fee > 0 ? <span className={classes.small}>{t("planFee", { fee: usd(fee, locale), percent: feePercent, total: usd(checkoutTotalCents(plan.usdCents, feePercent), locale) })}</span> : null}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <button type="submit" className={primary === "plan" ? classes.main : classes.other}>
              {t("subscribe")}
            </button>
          </form>
        )}
        <p className={classes.small}>{t("monthlyNote")}</p>
      </section>
      <section className={`${classes.card} offer-side`} aria-labelledby="offer-payg" data-offer="payg">
        <Heading className={classes.heading} id="offer-payg">
          {t("paygTitle")}
        </Heading>
        <p className={classes.lede}>{t("paygLede", { min: usd(PAY_AS_YOU_GO.minUsd * 100, locale) })}</p>
        <form action={payAction} className="offer-form">
          <input type="hidden" name="kind" value="payg" />
          {from ? <input type="hidden" name="from" value={from} /> : null}
          <PaygField feePercent={feePercent} defaultAmount={PAY_AS_YOU_GO.minUsd} inputClass={classes.input} hintClass={classes.small} />
          <button type="submit" className={primary === "payg" ? classes.main : classes.other}>
            {t("paygPay")}
          </button>
        </form>
        <p className={classes.small}>{t("paygNote")}</p>
      </section>
    </div>
  );
}
