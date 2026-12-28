"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { searchIntent, type SearchIntent } from "@/features/keywords/intent";
import { CopyButton } from "@/ui/app/copy-button";
import Link from "@/ui/app/link";

import { questionsAddress } from "./address";
import type { Question } from "./read";

type Shown = SearchIntent | "all";
const ORDER: readonly SearchIntent[] = ["learn", "compare", "buy", "broad"];

function QuestionItem({ question: { text, answer, source }, country, open }: { question: Question; country: string; open: boolean }) {
  const t = useTranslations("app.questions");
  return (
    <li>
      <details className="oml-fold qs-question" open={open}>
        <summary>{text}</summary>
        <div className="qs-answer">
          <p>{answer ?? t("noAnswer")}</p>
          <div className="qs-answer-end">
            {source ? (
              source.url ? (
                <a className="qs-link" href={source.url} target="_blank" rel="noopener noreferrer nofollow">
                  {source.domain}
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              ) : (
                <span className="oml-s">{source.domain}</span>
              )
            ) : null}
            <Link className="qs-link" href={questionsAddress(text, country)}>
              {t("goDeeper")}
            </Link>
          </div>
        </div>
      </details>
    </li>
  );
}

export function QuestionList({ questions, country }: { questions: readonly Question[]; country: string }) {
  const t = useTranslations("app.questions");
  const [shown, setShown] = useState<Shown>("all");
  const sorted = questions.map((question) => ({ question, intent: searchIntent(question.text) }));
  const groups = ORDER.map((intent) => ({ intent, count: sorted.filter((item) => item.intent === intent).length })).filter(({ count }) => count > 0);
  const visible = sorted.filter(({ intent }) => shown === "all" || shown === intent).map(({ question }) => question);
  return (
    <>
      <div className="qs-list-head">
        <h2 className="oml-h2" id="qs-list">
          {t("questionsTitle", { n: questions.length })}
        </h2>
        <CopyButton text={visible.map(({ text }) => text).join("\n")} label={t("copy")} />
      </div>
      {groups.length > 1 ? (
        <div className="oml-seg qs-groups" role="group" aria-label={t("groupsLabel")}>
          {[{ intent: "all" as const, count: sorted.length }, ...groups].map(({ intent, count }) => (
            <button key={intent} type="button" aria-pressed={shown === intent} onClick={() => setShown(intent)}>
              {t(`groups.${intent}`)} <span className="qs-count">{count}</span>
            </button>
          ))}
        </div>
      ) : null}
      <ul className="qs-list">
        {visible.map((question, index) => (
          <QuestionItem key={question.text} question={question} country={country} open={index === 0} />
        ))}
      </ul>
    </>
  );
}
