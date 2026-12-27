import { DEPTH } from "@/features/organic-rank/read";
import { firstPageOf, ZONES, type Zone, type ZoneCounts } from "@/features/organic-rank/standing";
import type { RankTexts } from "@/features/organic-rank/texts";

const FROM_THE_BOTTOM: readonly Zone[] = [...ZONES].reverse();

export type TrendCheck = { run: string; checkedAt: Date; zones: ZoneCounts };

const totalOf = (zones: ZoneCounts) => ZONES.reduce((sum, zone) => sum + zones[zone], 0);

export function RankTrend({ runs, t, shortDay }: { runs: TrendCheck[]; t: RankTexts; shortDay: Intl.DateTimeFormat }) {
  const highest = Math.max(...runs.map((run) => totalOf(run.zones)));
  const zoneName = (zone: Zone) => t(`zones.${zone}.name`, { max: DEPTH });
  return (
    <section className="oml-card" aria-labelledby="rk-trend">
      <div className="rk-title">
        <h2 id="rk-trend" className="oml-h2">
          {t("trendTitle")}
        </h2>
        <p className="oml-s">{t("trendLede")}</p>
      </div>
      <ol className="rk-trend">
        {runs.map((run) => {
          const total = totalOf(run.zones);
          return (
            <li key={run.run}>
              <span className="rk-trend-count">
                <strong>{firstPageOf(run.zones)}</strong> {t("scoreOf", { total })}
              </span>
              <span className="rk-trend-bar" style={{ height: `${(total / highest) * 100}%` }}>
                {FROM_THE_BOTTOM.filter((zone) => run.zones[zone]).map((zone) => {
                  const label = `${zoneName(zone)}: ${run.zones[zone]}`;
                  return (
                    <i key={zone} data-zone={zone} style={{ flexGrow: run.zones[zone] }} title={label}>
                      <span className="cx-only-reader">{label}. </span>
                    </i>
                  );
                })}
              </span>
              <span className="oml-s">{shortDay.format(run.checkedAt)}</span>
            </li>
          );
        })}
      </ol>
      <ul className="rk-legend" aria-hidden="true">
        {ZONES.map((zone) => (
          <li key={zone} data-zone={zone}>
            {zoneName(zone)}
          </li>
        ))}
      </ul>
    </section>
  );
}
