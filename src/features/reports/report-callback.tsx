"use client";

import { useTranslations } from "next-intl";

import type { ReportResult } from "./actions";

export function ReportCallback({ result }: { result: ReportResult | null }) {
  const t = useTranslations("app.clientReports");
  if (!result) return null;
  return result.ok ? (
    <p className="oml-s oml-ok" role="status">
      {t(`done.${result.action}`, { n: result.n ?? 0 })}
    </p>
  ) : (
    <p className="oml-s oml-bad" role="alert">
      {t(`errors.${result.codigo}`)}
    </p>
  );
}
