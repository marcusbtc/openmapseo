import { getLocale, getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";

import type { AccountCredits } from "@/features/account/overview";
import { CREDITS_PATH } from "@/features/credit-history/screen";
import type { Translate } from "@/features/health/types";
import Link from "@/ui/app/link";

const share = (part: number, whole: number) => ({ "--share": `${whole > 0 ? (part / whole) * 100 : 0}%` }) as CSSProperties;

export async function CreditPanel({ credits: { balance, usage } }: { credits: AccountCredits }) {
  const [t, tc, locale] = await Promise.all([getTranslations("app.telas.account.credits"), getTranslations("app.credits"), getLocale()]);
  const itemName = tc as unknown as Translate;
  const number = (n: number) => n.toLocaleString(locale);
  const dayFormat = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const dayName = (day: string) => dayFormat.format(new Date(`${day}T12:00:00Z`));
  const peak = Math.max(...usage.days.map((d) => d.credits));
  const rows = [...usage.items.map((item) => ({ name: itemName(`item.${item.label}`), credits: item.credits })), ...(usage.otherItems > 0 ? [{ name: t("other"), credits: usage.otherItems }] : [])];

  return (
    <section className="ma-panel" aria-labelledby="ma-credits">
      <div className="ma-panel-head">
        <div>
          <h2 id="ma-credits" className="ma-panel-label">
            {t("available")}
          </h2>
          <p className="ma-balance">{number(balance)}</p>
        </div>
        <Link href={CREDITS_PATH} className="oml-btn2 oml-sm">
          {t("history")}
        </Link>
      </div>
      {usage.total > 0 ? (
        <>
          <div>
            <p className="ma-usage-title">
              <span>{t("used")}</span>
              <strong>{number(usage.total)}</strong>
            </p>
            <div className="ma-bars" role="img" aria-label={t("chart", { n: usage.total, peak })}>
              {usage.days.map((d) => (
                <span key={d.day} className="ma-day" style={share(d.credits, peak)}>
                  {d.credits > 0 ? <i /> : null}
                  <b>{t("day", { day: dayName(d.day), n: d.credits })}</b>
                </span>
              ))}
            </div>
            <p className="ma-axis">
              <span>{dayName(usage.days[0]!.day)}</span>
              <span>{t("today")}</span>
            </p>
          </div>
          <ul className="ma-uses" aria-label={t("where")}>
            {rows.map((row) => (
              <li key={row.name}>
                <span>{row.name}</span>
                <strong>{number(row.credits)}</strong>
                <i style={share(row.credits, usage.total)} aria-hidden="true" />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="oml-p ma-panel-quiet">{t("none")}</p>
      )}
    </section>
  );
}
