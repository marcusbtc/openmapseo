import type { Metadata } from "next";
import { getLocale } from "next-intl/server";

import { reportTranslator } from "../copy";
import { isLanguage } from "../monthly/report-period";

import "./shared-report.css";

export async function sharedLinkMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = reportTranslator(isLanguage(locale) ? locale : "en");
  return { title: { absolute: t("missing.title") }, description: t("missing.text"), openGraph: null, twitter: null, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export async function SharedLinkMissing() {
  const locale = await getLocale();
  const t = reportTranslator(isLanguage(locale) ? locale : "en");
  return (
    <main className="rp rp-missing">
      <h1 className="rp-lock-title">{t("missing.title")}</h1>
      <p className="rp-lock-lede">{t("missing.text")}</p>
    </main>
  );
}
