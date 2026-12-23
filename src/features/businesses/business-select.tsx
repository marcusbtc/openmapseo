"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { useCurrentBusiness } from "@/features/businesses/business-context";
import { useBusinessChoice } from "@/features/businesses/current-business";

export function BusinessSelect() {
  const t = useTranslations("app.business");
  const { businesses, current } = useCurrentBusiness();
  const { choose, choosing, failed } = useBusinessChoice();
  const [picked, setPicked] = useState<string | null>(null);
  if (!businesses.length) return null;
  if (businesses.length === 1 && current) {
    return (
      <span className="biz-select-only" data-business-picker="">
        <span className="cx-only-reader">{t("picker")}: </span>
        {current.name}
      </span>
    );
  }
  return (
    <span className="biz-select" data-business-picker="">
      <span className="biz-select-field">
        <select
          aria-label={t("picker")}
          aria-busy={choosing}
          value={(choosing ? picked : null) ?? current?.id ?? ""}
          onChange={(e) => {
            setPicked(e.target.value);
            choose(e.target.value);
          }}
        >
          {current ? null : (
            <option value="" disabled>
              {t("pick")}
            </option>
          )}
          {businesses.map((business) => (
            <option key={business.id} value={business.id}>
              {business.city ? `${business.name} · ${business.city}` : business.name}
            </option>
          ))}
        </select>
      </span>
      {failed ? (
        <span role="alert" className="biz-select-error">
          {t("pickFailed")}
        </span>
      ) : null}
    </span>
  );
}
