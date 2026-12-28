import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";

import { AnswerBoard } from "./answer-board";
import type { AiTexts } from "./texts";
import { engineScores, questionsOf, visibilityOf, type Answer } from "./visibility";

function Gained({ gained, t }: { gained: number; t: AiTexts }) {
  if (!gained) return <p className="ai-gained">{t("gainedNone")}</p>;
  const Arrow = gained > 0 ? ArrowUp : ArrowDown;
  return (
    <p className="ai-gained" data-direction={gained > 0 ? "up" : "down"}>
      <Arrow size={15} strokeWidth={2.2} aria-hidden="true" />
      {gained > 0 ? t("gained", { n: gained }) : t("lost", { n: -gained })}
    </p>
  );
}

export function VisibilityHero({ answers, business, day, t, children }: { answers: Answer[]; business: string; day: Intl.DateTimeFormat; t: AiTexts; children: ReactNode }) {
  const visibility = visibilityOf(answers);
  const facts: Array<[string, number]> = [
    [t("factFirst"), visibility.first],
    [t("factSite"), visibility.fromSite],
  ];
  if (visibility.silent) facts.push([t("factSilent"), visibility.silent]);
  return (
    <section className="oml-hero" aria-labelledby="ai-score">
      <div className="oml-hero-panel">
        <p className="ai-score">
          {visibility.named}
          <span>{t("scoreOf", { total: visibility.answered })}</span>
        </p>
        <h2 className="ai-score-text" id="ai-score">
          {visibility.answered ? t("scoreText", { n: visibility.named }) : t("scoreNone")}
        </h2>
        {visibility.gained === null ? null : <Gained gained={visibility.gained} t={t} />}
        <dl className="ai-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="ai-panel-end">
          {children}
          <p className="ai-quiet">{t("lastCheck", { when: day.format(visibility.lastAt) })}</p>
        </div>
      </div>
      <AnswerBoard business={business} questions={questionsOf(answers)} engines={engineScores(answers)} />
    </section>
  );
}
