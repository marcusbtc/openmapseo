"use client";

import { useLocale, useTranslations } from "next-intl";

import { dateFormatter } from "@/platform/i18n/dates";

import { answerParagraphs } from "./answer-text";
import { Dot } from "./board-lines";
import type { MotorIa } from "./read";
import type { Answer, Question } from "./visibility";

const webPage = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

function Verdict({ answer: { mark, reading, when } }: { answer: Answer }) {
  const t = useTranslations("app.aiOverview");
  const day = dateFormatter(useLocale(), { day: "numeric", month: "short", year: "numeric" });
  const verdict = mark === "named" ? (reading.position ? t("answerNamedAt", { n: reading.position }) : t("answerNamed")) : t(mark === "absent" ? "answerAbsent" : "keySilent");
  return (
    <div className="ai-verdict">
      <span className="oml-chip" data-tone={mark === "named" ? "ok" : undefined}>
        {verdict}
      </span>
      {mark === "named" && reading.sentiment ? (
        <span className="oml-chip" data-tone={reading.sentiment === "negative" ? "bad" : undefined}>
          {t(`tone.${reading.sentiment}`)}
        </span>
      ) : null}
      <span className="oml-s">{day.format(when)}</span>
    </div>
  );
}

function AnswerBody({ answer: { mark, reading }, business }: { answer: Answer; business: string }) {
  const t = useTranslations("app.aiOverview");
  if (mark === "silent") return <p className="oml-p">{t("answerSilentText")}</p>;
  const others = reading.mentions ?? reading.others;
  return (
    <>
      <div className="ai-answer">
        {answerParagraphs(reading.text, business).map((paragraph, index) => (
          <p key={index} data-you={paragraph.you ? "true" : undefined}>
            {paragraph.pieces.map((piece, at) => (piece.strong ? <strong key={at}>{piece.text}</strong> : piece.text))}
          </p>
        ))}
      </div>
      {others.length ? (
        <div className="ai-extra">
          <h3 className="oml-h3">{t("answerOthers")}</h3>
          <p className="oml-p">{others.join(", ")}</p>
        </div>
      ) : null}
      {reading.sources.length ? (
        <div className="ai-extra">
          <h3 className="oml-h3">{t("answerSources")}</h3>
          <ul className="ai-pages">
            {reading.sources.map(({ domain, url }) => {
              const page = webPage(url);
              return (
                <li key={domain}>
                  {page ? (
                    <a href={page} target="_blank" rel="noopener noreferrer nofollow">
                      {domain}
                    </a>
                  ) : (
                    domain
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </>
  );
}

export function AnswerReader({ business, question, engine, choose }: { business: string; question: Question; engine: MotorIa; choose: (engine: MotorIa) => void }) {
  const t = useTranslations("app.aiOverview");
  const answer = question.answers.find((item) => item.engine === engine);
  if (!answer) return null;
  return (
    <div className="ai-reader">
      <div className="oml-seg ai-switch" role="group" aria-label={t("answerEngines")}>
        {question.answers.map((item) => (
          <button key={item.engine} type="button" aria-pressed={item.engine === engine} onClick={() => choose(item.engine)}>
            <Dot mark={item.mark} position={item.reading.position} />
            {t(`enginesShort.${item.engine}`)}
          </button>
        ))}
      </div>
      <Verdict answer={answer} />
      <AnswerBody answer={answer} business={business} />
    </div>
  );
}
