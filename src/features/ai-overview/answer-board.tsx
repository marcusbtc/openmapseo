"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { AnswerReader } from "./answer-reader";
import { BoardLine, BoardLines, Dot } from "./board-lines";
import { DialogFrame } from "./dialog-frame";
import type { MotorIa } from "./read";
import type { Answer, EngineScore, Question } from "./visibility";

const FIRST_QUESTIONS = 6;

type Texts = ReturnType<typeof useTranslations<"app.aiOverview">>;

function cellLabel({ search, engine, mark, reading }: Answer, t: Texts): string {
  const names = { search, engine: t(`enginesShort.${engine}`) };
  if (mark === "silent") return t("cellSilent", names);
  if (mark === "absent") return t("cellAbsent", names);
  return reading.position ? t("cellNamed", { ...names, n: reading.position }) : t("cellNamedPlain", names);
}

export function AnswerBoard({ business, questions, engines }: { business: string; questions: Question[]; engines: EngineScore[] }) {
  const t = useTranslations("app.aiOverview");
  const dialog = useRef<HTMLDialogElement>(null);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<{ search: string; engine: MotorIa } | null>(null);
  const shown = all ? questions : questions.slice(0, FIRST_QUESTIONS);
  const hidden = questions.length - shown.length;
  const question = questions.find((item) => item.search === open?.search);
  const silent = questions.some((item) => item.answers.some((answer) => answer.mark === "silent"));

  return (
    <section className="ai-board" aria-label={t("boardLabel", { name: business })}>
      <BoardLines
        columns={engines.length}
        corner={t("questions")}
        head={engines.map((score) => (
          <span key={score.engine} className="ai-engine">
            <strong>{t(`enginesShort.${score.engine}`)}</strong>
            <span>{t("engineScore", { n: score.named, total: score.answered })}</span>
          </span>
        ))}
      >
        {shown.map((item) => (
          <BoardLine key={item.search} search={item.search} note={t("rowScore", { n: item.named, total: item.answered })}>
            {engines.map(({ engine }) => {
              const answer = item.answers.find((one) => one.engine === engine);
              if (!answer) return <span key={engine} />;
              return (
                <button
                  key={engine}
                  type="button"
                  className="ai-cell"
                  aria-label={cellLabel(answer, t)}
                  onClick={() => {
                    setOpen({ search: item.search, engine });
                    dialog.current?.showModal();
                  }}
                >
                  <Dot mark={answer.mark} position={answer.reading.position} />
                </button>
              );
            })}
          </BoardLine>
        ))}
      </BoardLines>
      {hidden > 0 ? (
        <button type="button" className="ai-more" onClick={() => setAll(true)}>
          {t("moreQuestions", { n: hidden })}
        </button>
      ) : null}
      <ul className="ai-key">
        <li>
          <span className="ai-dot" data-mark="named" aria-hidden="true">
            1
          </span>
          {t("keyNamed")}
        </li>
        <li>
          <Dot mark="absent" />
          {t("keyAbsent")}
        </li>
        {silent ? (
          <li>
            <Dot mark="silent" />
            {t("keySilent")}
          </li>
        ) : null}
        <li>{t("keyHint")}</li>
      </ul>
      <DialogFrame dialog={dialog} title={question?.search ?? ""}>
        {question && open ? <AnswerReader business={business} question={question} engine={open.engine} choose={(engine) => setOpen({ search: question.search, engine })} /> : null}
      </DialogFrame>
    </section>
  );
}
