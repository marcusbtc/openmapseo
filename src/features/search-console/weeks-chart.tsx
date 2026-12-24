import type { Metric, Period } from "./model";
import type { SearchConsoleTexts } from "./texts";

export function WeeksChart({ periods, metric, t, locale }: { periods: Period[]; metric: Metric; t: SearchConsoleTexts; locale: string }) {
  const highest = Math.max(1, ...periods.flatMap((period) => period.weeks.map((week) => week.value)));
  const number = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const dayOf = (date: string) => day.format(new Date(`${date}T00:00:00Z`));
  return (
    <section className="sc-chart" aria-labelledby="sc-chart-title">
      <h2 className="sc-chart-title" id="sc-chart-title">
        {t(`chart.${metric}`)}
      </h2>
      <ol className="sc-periods">
        {periods.map((period) => (
          <li key={period.name} className="sc-period" data-period={period.name}>
            <p className="sc-period-name">
              <span>{t(`periods.${period.name}`)}</span>
              <strong>{number.format(period.total)}</strong>
            </p>
            <ol className="sc-weeks">
              {period.weeks.map((week) => {
                const label = t(`weekOf.${metric}`, { date: dayOf(week.start), n: week.value });
                return (
                  <li key={week.start} title={label}>
                    <span className="cx-only-reader">{label}</span>
                    <span className="sc-week-bar" style={{ height: `${(week.value / highest) * 100}%` }} aria-hidden="true">
                      <span className="sc-week-value">{compact.format(week.value)}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="sc-period-days">{t("days", { start: dayOf(period.start), end: dayOf(period.end) })}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
