"use client";

import { useLocale, useTranslations } from "next-intl";

import Link from "@/ui/app/link";
import { WriterOnly } from "@/ui/app/writer";

import { dayAndMonth } from "./calendar/calendar-views";
import type { PostsOverview } from "./overview";
import type { CalendarSetup, PostCalendarState } from "./calendar/use-post-calendar";
import { WeekLanes } from "./calendar/week-lanes";

type Props = { setup: CalendarSetup; calendar: PostCalendarState; overview: PostsOverview; onFill: () => void };

export function PostsHero({ setup, calendar, overview, onFill }: Props) {
  const { aiOn, connected } = setup;
  const { goTo } = calendar;
  const { weeks, covered, gaps, stuck, ready, lastOut, streak, step } = overview;
  const t = useTranslations("app.calendario.dash");
  const locale = useLocale();
  const facts: Array<[string, string]> = [];
  if (lastOut) facts.push([t("lastOut"), dayAndMonth(lastOut.dia, locale)]);
  if (streak > 1) facts.push([t("streakLabel"), String(streak)]);
  if (!connected) facts.push([t("google"), t("notConnected")]);

  const run = {
    fix: () => goTo("escrever", stuck[0]?.id ?? null),
    first: () => goTo("escrever", null, { ai: aiOn }),
    connect: () => undefined,
    review: () => goTo("escrever", ready[0]?.id ?? null),
    fill: () => (aiOn ? onFill() : goTo("escrever", null, { day: gaps[0]?.start })),
    write: () => goTo("escrever", null, { ai: aiOn }),
  }[step];
  const why = { fix: t("why.fix", { n: stuck.length }), first: t("why.first"), connect: t("why.connect"), review: t("why.review", { n: ready.length }), fill: t("why.fill", { n: gaps.length }), write: t("why.write") }[step];

  return (
    <section className="oml-hero" aria-labelledby="pd-standing">
      <div className="oml-hero-panel pd-panel">
        <p className="pd-score">
          {covered}
          <span>{t("scoreOf", { total: weeks.length })}</span>
        </p>
        <h2 className="pd-score-text" id="pd-standing">
          {t("scoreText")}
        </h2>
        {facts.length ? (
          <dl className="pd-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <WriterOnly>
          <div className="pd-panel-end">
            <p className="pd-why">{why}</p>
            {step === "connect" ? (
              <Link className="oml-btn" href="/app/connections">
                {t("step.connect")}
              </Link>
            ) : (
              <button type="button" className="oml-btn" onClick={run}>
                {t(`step.${step}`)}
              </button>
            )}
          </div>
        </WriterOnly>
      </div>
      <WeekLanes weeks={weeks} setup={setup} calendar={calendar} />
    </section>
  );
}
