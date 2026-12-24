"use client";

import { useTranslations } from "next-intl";

import type { BrandResult } from "./brand-actions";

export function SaveLine({ saving, result }: { saving: boolean; result: BrandResult | null }) {
  const t = useTranslations("app.brand");
  return (
    <div className="br-save">
      <button type="submit" className="oml-btn" disabled={saving} aria-busy={saving}>
        {saving ? t("saving") : t("save")}
      </button>
      {result ? (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "oml-s oml-ok" : "oml-s oml-bad"}>
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
