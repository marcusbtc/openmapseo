"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { compareWithCompetitors, readGoalInput, reviewGoal, TARGET_DEFAULT, type Rival } from "./goal";

export type GoalStart = { rating: number | null; count: number | null };

const LOOKS = {
  app: { input: "oml-in", note: "oml-s", scroll: "oml-t-scroll", table: "oml-t" },
  site: { input: "rg-input", note: "rg-note", scroll: "rg-scroll", table: "rg-table" },
} as const;

export function ReviewGoalCalculator({ start, rivals, competitorsHref, heading = "h2", look = "site" }: { start: GoalStart; rivals?: Rival[]; competitorsHref?: string; heading?: "h2" | "h3"; look?: keyof typeof LOOKS }) {
  const c = LOOKS[look];
  const t = useTranslations("reviewGoal");
  const locale = useLocale();
  const id = useId();
  const [rating, setRating] = useState(start.rating === null ? "" : String(start.rating));
  const [count, setCount] = useState(start.count === null ? "" : String(start.count));
  const [target, setTarget] = useState(String(start.rating !== null && start.rating >= TARGET_DEFAULT ? Math.min(5, Math.round((start.rating + 0.1) * 10) / 10) : TARGET_DEFAULT));
  const read = readGoalInput({ rating, count, target });
  const num = (n: number, digits = 1) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const goal = read.ok ? reviewGoal(read.input) : null;
  const Heading = heading;
  const result = !read.ok
    ? t(`errors.${read.error}`)
    : read.input.count === 0
      ? t("first")
      : !goal?.reachable
        ? t("impossible")
        : goal.needed === 0
          ? t("already", { rating: num(read.input.rating), target: num(read.input.target) })
          : t("needed", { n: goal.needed ?? 0, rating: num(read.input.rating), target: num(read.input.target), total: (read.input.count + (goal.needed ?? 0)).toLocaleString(locale) });
  const gaps = read.ok && rivals?.length ? compareWithCompetitors({ rating: read.input.rating, count: read.input.count }, rivals) : [];
  return (
    <div className="rg" data-review-goal="">
      <div className="rg-fields">
        <label className="rg-field">
          <span className="rg-label">{t("rating")}</span>
          <input className={c.input} inputMode="decimal" autoComplete="off" value={rating} onChange={(e) => setRating(e.target.value)} placeholder="4.3" aria-describedby={`${id}-result`} data-review-goal-field="rating" />
        </label>
        <label className="rg-field">
          <span className="rg-label">{t("count")}</span>
          <input className={c.input} inputMode="numeric" autoComplete="off" value={count} onChange={(e) => setCount(e.target.value)} placeholder="128" aria-describedby={`${id}-result`} data-review-goal-field="count" />
        </label>
        <label className="rg-field">
          <span className="rg-label">{t("target")}</span>
          <input className={c.input} inputMode="decimal" autoComplete="off" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="4.8" aria-describedby={`${id}-result`} data-review-goal-field="target" />
        </label>
      </div>
      <p className="rg-result" id={`${id}-result`} role="status" aria-live="polite" data-review-goal-result={read.ok ? "ok" : "error"}>
        {goal && read.ok && goal.reachable && (goal.needed ?? 0) > 0 && read.input.count > 0 ? <strong className="rg-number">{(goal.needed ?? 0).toLocaleString(locale)}</strong> : null}
        <span>{result}</span>
      </p>
      <p className={c.note}>{t("note")}</p>
      {rivals ? (
        <section className="rg-rivals" aria-labelledby={`${id}-rivals`}>
          <Heading className="rg-heading" id={`${id}-rivals`}>
            {t("rivalsTitle")}
          </Heading>
          {gaps.length ? (
            <div className={c.scroll}>
              <table className={c.table}>
                <thead>
                  <tr>
                    <th scope="col">{t("rivalName")}</th>
                    <th scope="col">{t("rivalRating")}</th>
                    <th scope="col">{t("rivalCount")}</th>
                    <th scope="col">{t("rivalMatch")}</th>
                    <th scope="col">{t("rivalPass")}</th>
                  </tr>
                </thead>
                <tbody>
                  {gaps.map((gap) => (
                    <tr key={gap.name}>
                      <th scope="row">{gap.name}</th>
                      <td>{num(gap.rating)}</td>
                      <td>{gap.reviewCount.toLocaleString(locale)}</td>
                      <td>{gap.toMatchRating === null ? t("outOfReach") : gap.toMatchRating.toLocaleString(locale)}</td>
                      <td>{gap.toPassCount.toLocaleString(locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={c.note}>
              {t("rivalsNone")}{" "}
              {competitorsHref ? (
                <a className="rg-link" href={competitorsHref}>
                  {t("rivalsLink")}
                </a>
              ) : null}
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
