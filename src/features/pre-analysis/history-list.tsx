"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { forView, savedHref } from "@/features/pre-analysis/address";
import type { HistoryEntry } from "@/features/pre-analysis/history";
import { levelTone } from "@/features/pre-analysis/scale-parts";
import Link from "@/ui/app/link";

const FIRST_SHOWN = 6;

function Change({ points }: { points: number }) {
  const t = useTranslations("app.pre.history");
  const direction = points > 0 ? "up" : points < 0 ? "down" : "same";
  return (
    <span className="cx-pre-history-change" data-direction={direction}>
      {t(`change.${direction}`, { n: Math.abs(points) })}
    </span>
  );
}

export function PreAnalysisHistory({ entries, openId, clientView }: { entries: HistoryEntry[]; openId: string | null; clientView: boolean }) {
  const t = useTranslations("app.pre");
  const [all, setAll] = useState(() => entries.findIndex((entry) => entry.id === openId) >= FIRST_SHOWN);
  const shown = all ? entries : entries.slice(0, FIRST_SHOWN);
  return (
    <section className="oml-card" aria-labelledby="pre-analysis-history">
      <div className="cx-pre-history-head">
        <h2 className="oml-h2" id="pre-analysis-history">
          {t("history.title")}
        </h2>
        <p className="oml-s">{t("history.lede")}</p>
      </div>
      <ul className="cx-pre-history-list">
        {shown.map((entry) => (
          <li key={entry.id}>
            <Link className="cx-pre-history-entry" href={forView(savedHref(entry.id), clientView)} aria-current={entry.id === openId ? "true" : undefined} prefetch={false}>
              <span className="oml-chip cx-pre-history-score" data-tone={levelTone(entry.level)} aria-label={t("report.scoreOf", { score: entry.score })}>
                {entry.score}
              </span>
              <span className="cx-pre-history-text">
                <span className="cx-pre-history-name">{entry.name}</span>
                <span className="oml-s">
                  {[entry.depth === "completa" ? t("full") : t("quick"), entry.readAt, entry.profileOnly ? t("history.profileOnly") : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              {entry.change === null ? null : <Change points={entry.change} />}
            </Link>
          </li>
        ))}
      </ul>
      {entries.length > FIRST_SHOWN ? (
        <button type="button" className="oml-btn3 cx-pre-history-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("history.less") : t("history.more", { n: entries.length - FIRST_SHOWN })}
        </button>
      ) : null}
    </section>
  );
}
