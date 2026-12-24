import type { CSSProperties } from "react";

import type { Pulse, Week } from "./pulse";
import { dayFormatter, type PostTexts } from "./texts";

const MAX_DOTS = 5;
const GHOST_WEEKS = [1, 0, 1, 2, 0, 1, 1, 0, 0, 1, 2, 1, 0, 1, 1, 3, 1, 0, 1, 0, 2, 1, 1, 0, 1, 1];
const columns = (n: number) => ({ "--columns": n }) as CSSProperties;

function WeekColumn({ week, name, count }: { week: Week; name: string; count: string }) {
  const hidden = week.marks.length - MAX_DOTS;
  return (
    <>
      <span className="pa-dots" data-empty={week.marks.length ? undefined : ""} aria-hidden="true">
        {week.marks.slice(0, MAX_DOTS).map((mark, index) => (
          <i key={index} data-photo={mark.image ? "yes" : "no"} />
        ))}
        {hidden > 0 ? <b>+{hidden}</b> : null}
      </span>
      <span className="pa-tip">
        <strong>{count}</strong>
        <span>{name}</span>
      </span>
    </>
  );
}

export function WeekStrip({ pulse, locale, t }: { pulse: Pulse; locale: string; t: PostTexts }) {
  const { weeks, silence, activeWeeks } = pulse;
  const short = dayFormatter(locale, { day: "numeric", month: "short" });
  const month = dayFormatter(locale, { month: "short" });
  const startsMonth = (index: number) => index > 0 && weeks[index].from.slice(0, 7) !== weeks[index - 1].from.slice(0, 7);
  return (
    <div className="pa-strip">
      <div className="pa-strip-head">
        <h3>{t("weeksTitle", { active: activeWeeks, total: weeks.length })}</h3>
        <ul className="pa-legend" aria-hidden="true">
          <li>
            <i data-photo="yes" />
            {t("withPhoto")}
          </li>
          <li>
            <i data-photo="no" />
            {t("withoutPhoto")}
          </li>
        </ul>
      </div>
      <ol className="pa-weeks" style={columns(weeks.length)} data-goal={t("goal")}>
        {weeks.map((week, index) => (
          <li key={week.to} data-side={index < weeks.length / 2 ? "start" : "end"}>
            {silence?.start === index ? (
              <span className="pa-silence" style={{ "--span": silence.length } as CSSProperties}>
                {t("silence", { n: silence.length })}
              </span>
            ) : null}
            <WeekColumn week={week} name={t("weekRange", { from: short(week.from), to: short(week.to) })} count={t("weekCount", { n: week.marks.length })} />
            {startsMonth(index) ? (
              <span className="pa-month" aria-hidden="true">
                {month(week.from)}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function GhostStrip({ title, text }: { title: string; text: string }) {
  return (
    <div className="pa-strip">
      <div className="pa-strip-head pa-strip-intro">
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <ol className="pa-weeks pa-ghost" style={columns(GHOST_WEEKS.length)} aria-hidden="true">
        {GHOST_WEEKS.map((count, index) => (
          <li key={index}>
            <span className="pa-dots" data-empty={count ? undefined : ""}>
              {Array.from({ length: count }, (_, dot) => (
                <i key={dot} />
              ))}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
