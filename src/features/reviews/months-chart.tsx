import type { Translate } from "@/features/health/types";
import { capitalizeFirst, formatDate } from "@/platform/i18n/dates";

import styles from "./overview.module.css";
import type { MonthCount } from "./summary";

export function MonthsChart({ months, t, locale }: { months: MonthCount[]; t: Translate; locale: string }) {
  const highest = Math.max(1, ...months.map((entry) => entry.good + entry.low));
  const name = (month: string, options: Intl.DateTimeFormatOptions) => capitalizeFirst(formatDate(`${month}-01T00:00:00Z`, locale, { ...options, timeZone: "UTC" }), locale);
  return (
    <figure className={styles.months}>
      <ol className={styles.columns} aria-label={t("overview.monthsTitle")}>
        {months.map((entry) => {
          const total = entry.good + entry.low;
          return (
            <li key={entry.month} className={styles.month}>
              <span className={styles.sr}>{t("overview.monthLabel", { month: name(entry.month, { month: "long", year: "numeric" }), good: entry.good, low: entry.low })}</span>
              <span className={styles.plot} aria-hidden="true">
                <span className={styles.total}>{total || ""}</span>
                <span className={styles.stack} style={{ height: `${(total / highest) * 100}%` }}>
                  {entry.low ? <i data-part="low" style={{ flexGrow: entry.low }} /> : null}
                  {entry.good ? <i data-part="good" style={{ flexGrow: entry.good }} /> : null}
                </span>
              </span>
              <span className={styles.tick} aria-hidden="true">
                {name(entry.month, { month: "short" }).replace(".", "")}
              </span>
              <span className={styles.tip} aria-hidden="true">
                <strong>{name(entry.month, { month: "long", year: "numeric" })}</strong>
                <span>{t("overview.tipGood", { n: entry.good })}</span>
                <span>{t("overview.tipLow", { n: entry.low })}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className={styles.legend}>
        <span>
          <i data-part="good" aria-hidden="true" />
          {t("overview.good")}
        </span>
        <span>
          <i data-part="low" aria-hidden="true" />
          {t("overview.low")}
        </span>
      </figcaption>
    </figure>
  );
}
