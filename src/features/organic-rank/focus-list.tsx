import { ArrowUpRight, SearchX, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";

import { DEPTH, urlPath, type RankRow } from "@/features/organic-rank/read";
import { focusOf, type Focus } from "@/features/organic-rank/standing";
import type { RankTexts } from "@/features/organic-rank/texts";

const ICONS: Record<Focus["kind"], LucideIcon> = { near: TrendingUp, dropped: TrendingDown, left: TrendingDown, missing: SearchX };

function reason({ kind, row }: Focus, t: RankTexts): string {
  const rank = row.current.rank ?? 0;
  const before = row.previous ?? 0;
  if (kind === "near") return t("focus.near", { rank, places: rank - 10 });
  if (kind === "dropped") return t("focus.dropped", { before, rank });
  if (kind === "left") return t("focus.left", { before, max: DEPTH });
  return t("focus.missing", { max: DEPTH });
}

export function FocusList({ rows, t }: { rows: RankRow[]; t: RankTexts }) {
  const focus = focusOf(rows);
  return (
    <section className="oml-card" aria-labelledby="rk-focus">
      <h2 id="rk-focus" className="oml-h2">
        {t("focusTitle")}
      </h2>
      {focus.length ? (
        <ul className="rk-focus">
          {focus.map((item) => {
            const Icon = ICONS[item.kind];
            const { url } = item.row.current;
            return (
              <li key={item.row.keyword}>
                <span className="rk-focus-icon" data-kind={item.kind}>
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="rk-focus-text">
                  <h3 className="oml-h3">{item.row.keyword}</h3>
                  <p className="oml-p">
                    {reason(item, t)} {t(`focusStep.${item.kind}`)}
                  </p>
                  {url ? (
                    <a className="rk-focus-link" href={url} target="_blank" rel="noopener noreferrer nofollow">
                      <span>{t("openPage", { page: urlPath(url) ?? url })}</span>
                      <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="oml-p">{t("focusNone")}</p>
      )}
    </section>
  );
}
