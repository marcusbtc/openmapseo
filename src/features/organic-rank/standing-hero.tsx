import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";

import { RankLadder } from "@/features/organic-rank/ladder";
import type { RankRow } from "@/features/organic-rank/read";
import { standingOf } from "@/features/organic-rank/standing";
import type { RankTexts } from "@/features/organic-rank/texts";

function Gained({ gained, t }: { gained: number; t: RankTexts }) {
  if (!gained) return <p className="rk-gained">{t("gainedNone")}</p>;
  const Arrow = gained > 0 ? ArrowUp : ArrowDown;
  return (
    <p className="rk-gained" data-direction={gained > 0 ? "up" : "down"}>
      <Arrow size={15} strokeWidth={2.2} aria-hidden="true" />
      {gained > 0 ? t("gained", { n: gained }) : t("lost", { n: -gained })}
    </p>
  );
}

export function StandingHero({ rows, domain, lastCheck, number, t, children }: { rows: RankRow[]; domain: string; lastCheck: string; number: Intl.NumberFormat; t: RankTexts; children: ReactNode }) {
  const standing = standingOf(rows);
  const facts: Array<[string, string | number]> = standing.gained === null ? [] : [[t("factRose"), standing.rose], [t("factDropped"), standing.dropped], [t("factSame"), standing.same]];
  if (standing.average !== null) facts.push([t("averageLabel"), number.format(standing.average)]);
  return (
    <section className="oml-hero" aria-labelledby="rk-standing">
      <div className="oml-hero-panel">
        <p className="rk-score">
          {standing.firstPage}
          <span>{t("scoreOf", { total: standing.total })}</span>
        </p>
        <h2 className="rk-score-text" id="rk-standing">
          {t("scoreText", { n: standing.firstPage })}
        </h2>
        {standing.gained === null ? null : <Gained gained={standing.gained} t={t} />}
        <dl className="rk-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="rk-panel-end">
          {children}
          <p className="rk-quiet">{t("lastCheck", { when: lastCheck })}</p>
        </div>
      </div>
      <RankLadder rows={rows} domain={domain} t={t} />
    </section>
  );
}
