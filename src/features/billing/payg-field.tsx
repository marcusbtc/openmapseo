"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import { PAY_AS_YOU_GO, paygCredits, readPaygAmount } from "./offer";
import { checkoutTotalCents, feeCents } from "./stripe/fee";
import { usd } from "./usd";

export function PaygField({ feePercent, defaultAmount, inputClass, hintClass }: { feePercent: number; defaultAmount: number; inputClass: string; hintClass: string }) {
  const t = useTranslations("offer");
  const locale = useLocale();
  const id = useId();
  const [raw, setRaw] = useState(String(defaultAmount));
  const amount = readPaygAmount(raw);
  const limits = { min: usd(PAY_AS_YOU_GO.minUsd * 100, locale), max: usd(PAY_AS_YOU_GO.maxUsd * 100, locale) };
  const cents = (amount ?? 0) * 100;
  return (
    <div className="offer-payg-field">
      <label htmlFor={id}>{t("amountLabel")}</label>
      <input
        id={id}
        className={inputClass}
        type="number"
        name="amount"
        inputMode="numeric"
        min={PAY_AS_YOU_GO.minUsd}
        max={PAY_AS_YOU_GO.maxUsd}
        step={1}
        required
        value={raw}
        aria-describedby={`${id}-out`}
        onChange={(event) => setRaw(event.target.value)}
      />
      <output id={`${id}-out`} htmlFor={id} className="offer-payg-out" aria-live="polite" data-valid={amount === null ? "false" : "true"}>
        {amount === null ? (
          <span className={hintClass}>{t("amountError", limits)}</span>
        ) : (
          <>
            <span className="offer-payg-credits">{t("paygCredits", { credits: paygCredits(amount) })}</span>
            {feePercent > 0 ? (
              <span className={hintClass}>{t("paygTotal", { fee: usd(feeCents(cents, feePercent), locale), percent: feePercent, total: usd(checkoutTotalCents(cents, feePercent), locale) })}</span>
            ) : null}
          </>
        )}
      </output>
      <p className={hintClass}>{t("amountHint", limits)}</p>
    </div>
  );
}
