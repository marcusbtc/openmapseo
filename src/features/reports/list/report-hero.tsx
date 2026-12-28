"use client";

import { useTranslations } from "next-intl";
import { type ReactNode } from "react";

import { buildAllNow } from "../actions";
import { STATE_ORDER, type NextAction, type SentState } from "./report-list-model";
import type { ReportLanguage } from "../monthly/report-period";
import { useAnswer } from "@/ui/state/use-work";
import { useCanWrite } from "@/ui/app/writer";
import Link from "@/ui/app/link";

type HeroProps = { month: string; monthFull: string; counts: Record<SentState, number>; next: NextAction | null; language: ReportLanguage; children: ReactNode };

function NextButton({ next, language }: { next: NextAction; language: ReportLanguage }) {
  const t = useTranslations("app.clientReports");
  const canWrite = useCanWrite();
  const [result, build, building] = useAnswer(buildAllNow, null);
  if (next.kind === "empty")
    return (
      <Link className="oml-btn" href={next.page}>
        {t("nextEmptyAction")}
      </Link>
    );
  if (next.kind !== "build")
    return (
      <a className="oml-btn" href={next.page} target="_blank" rel="noopener">
        {t("nextCheckAction")}
      </a>
    );
  if (!canWrite) return null;
  return (
    <form action={build} className="rl-hero-form">
      <input type="hidden" name="idioma" value={language} />
      <input type="hidden" name="only" value="missing" />
      <button type="submit" className="oml-btn" disabled={building} aria-busy={building}>
        {t("nextBuildAction", { n: next.count })}
      </button>
      {result && !result.ok ? (
        <p className="rl-hero-problem" role="alert">
          {t(`errors.${result.code}`)}
        </p>
      ) : null}
    </form>
  );
}

export function ReportHero({ month, monthFull, counts, next, language, children }: HeroProps) {
  const t = useTranslations("app.clientReports");
  const total = STATE_ORDER.reduce((sum, state) => sum + counts[state], 0);
  const ready = total - counts.missing - counts.empty;
  const nextText = !next ? null : next.kind === "build" ? t("nextBuild", { n: next.count, month }) : next.kind === "empty" ? t("nextEmpty", { client: next.client, month }) : next.kind === "check" ? t("nextCheck", { client: next.client }) : next.kind === "wait" ? t("nextWait", { n: next.count }) : t("nextDone", { month });
  return (
    <section className="oml-hero oml-hero-wide rl-hero" aria-labelledby="rl-month">
      <div className="oml-hero-panel">
        <h2 id="rl-month" className="rl-hero-month">
          {monthFull}
        </h2>
        <p className="rl-hero-count">
          <strong>{t("ready", { ready, total })}</strong>
          {t("readyText", { n: total })}
        </p>
        <div className="rl-split" aria-hidden="true">
          {STATE_ORDER.filter((state) => counts[state]).map((state) => (
            <i key={state} data-state={state} style={{ flexGrow: counts[state] }} />
          ))}
        </div>
        <dl className="rl-legend">
          {STATE_ORDER.filter((state) => state !== "empty" || counts.empty).map((state) => (
            <div key={state} data-state={state}>
              <dt>{t(`state.${state}`)}</dt>
              <dd>{counts[state]}</dd>
            </div>
          ))}
        </dl>
        {next ? (
          <div className="rl-hero-next">
            <p>{t("nextLabel")}</p>
            <strong>{nextText}</strong>
            <NextButton next={next} language={language} />
          </div>
        ) : null}
      </div>
      <div className="rl-hero-paper">{children}</div>
    </section>
  );
}
