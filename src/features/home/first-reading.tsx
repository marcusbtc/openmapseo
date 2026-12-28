"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { WhenBilling } from "@/features/credits/when-billing";
import Link from "@/ui/app/link";

import { useMapReading } from "./use-map-reading";

export type FirstReadingProps = { businessId: string; keyword: string; size: number; spacingKm: number; credits: number; balance: number; mustAddCredits: boolean };

export function FirstReading({ businessId, keyword: suggested, size, spacingKm, credits, balance, mustAddCredits }: FirstReadingProps) {
  const t = useTranslations("app.dashboard");
  const grid = useTranslations("app.grid");
  const [keyword, setKeyword] = useState(suggested);
  const { read, reading, problem } = useMapReading({ businessId, size, spacingKm });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    read(keyword);
  }

  return (
    <form className="db-first" onSubmit={submit} aria-busy={reading}>
      <label className="db-first-keyword">
        <span className="db-quiet">{t("searchLabel")}</span>
        <span className="db-box">
          <input className="oml-in oml-in-navy" value={keyword} onChange={(event) => setKeyword(event.target.value)} maxLength={80} autoComplete="off" required disabled={reading} />
          <Pencil size={16} aria-hidden="true" />
        </span>
      </label>
      <div className="db-panel-end">
        {problem ? (
          <p className="db-problem" role="alert">
            {problem}
          </p>
        ) : null}
        {mustAddCredits ? (
          <Link className="oml-btn" href={PURCHASE_PATH}>
            {grid("addCredits")}
          </Link>
        ) : (
          <button className="oml-btn" type="submit" disabled={reading} aria-busy={reading}>
            {reading ? t("firstReading") : t("firstAction")}
          </button>
        )}
        {reading ? (
          <p className="db-quiet db-price" role="status">
            {t("firstWait", { n: size * size })}
          </p>
        ) : (
          <WhenBilling uses="data">
            <p className="db-quiet db-price">{t("firstPrice", { credits, balance })}</p>
          </WhenBilling>
        )}
      </div>
    </form>
  );
}
