import { change, DEPTH, type RankRow } from "@/features/organic-rank/read";
import { ZONES, zoneOf, type Zone } from "@/features/organic-rank/standing";
import { rowAnchor, type RankTexts } from "@/features/organic-rank/texts";

import { MoveMark } from "./move";

const MAX_CHIPS = 8;

function Rung({ zone, t, children }: { zone: Zone; t: RankTexts; children: React.ReactNode }) {
  return (
    <li className="rk-rung" data-zone={zone}>
      <span className="rk-rung-name">
        <strong>{t(`zones.${zone}.name`, { max: DEPTH })}</strong>
        <span>{t(`zones.${zone}.place`, { max: DEPTH })}</span>
      </span>
      {children}
    </li>
  );
}

function FirstPageEnd({ t }: { t: RankTexts }) {
  return (
    <li className="rk-fold">
      <span>{t("firstPageEnd")}</span>
    </li>
  );
}

export function RankLadder({ rows, domain, t }: { rows: RankRow[]; domain: string; t: RankTexts }) {
  const placed = rows.map((row, index) => ({ row, index, zone: zoneOf(row.current.rank) }));
  return (
    <section className="rk-ladder" aria-label={t("ladderLabel", { domain })}>
      <ol>
        {ZONES.flatMap((zone) => {
          const here = placed.filter((item) => item.zone === zone);
          const rung = (
            <Rung key={zone} zone={zone} t={t}>
              {here.length ? (
                <ul className="rk-chips">
                  {here.slice(0, MAX_CHIPS).map(({ row, index }) => (
                    <li key={index}>
                      <a className="rk-chip" href={`#${rowAnchor(index)}`}>
                        <span className="rk-dot">{row.current.rank}</span>
                        <span className="rk-chip-word">{row.keyword}</span>
                        <MoveMark move={change(row.current.rank, row.previous)} t={t} />
                      </a>
                    </li>
                  ))}
                  {here.length > MAX_CHIPS ? <li className="rk-quiet">{t("moreKeywords", { n: here.length - MAX_CHIPS })}</li> : null}
                </ul>
              ) : (
                <span className="rk-quiet">{t("zoneNone")}</span>
              )}
            </Rung>
          );
          return zone === "first" ? [rung, <FirstPageEnd key="end" t={t} />] : [rung];
        })}
      </ol>
    </section>
  );
}

export function LadderGuide({ t }: { t: RankTexts }) {
  return (
    <section className="oml-hero oml-hero-solo rk-guide" aria-labelledby="rk-guide-title">
      <h2 className="rk-guide-title" id="rk-guide-title">
        {t("guideTitle")}
      </h2>
      <div className="rk-ladder">
        <ol>
          {ZONES.flatMap((zone) => {
            const rung = (
              <Rung key={zone} zone={zone} t={t}>
                <span className="rk-meaning">{t(`zones.${zone}.meaning`)}</span>
              </Rung>
            );
            return zone === "first" ? [rung, <FirstPageEnd key="end" t={t} />] : [rung];
          })}
        </ol>
      </div>
    </section>
  );
}
