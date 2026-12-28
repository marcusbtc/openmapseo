"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Logo } from "@/ui/app/logo";
import { useWork } from "@/ui/state/use-work";

import { saveStepAction, skipStepAction } from "./actions";
import { questionText, type QuizTranslate } from "./copy";
import { ERROR_ID, StepFields, TITLE_ID } from "./fields";
import { buildPlan } from "./plan";
import { isShop, progressFlow, type AnswerError, type Answers, type Progress, type QuizStep } from "./quiz";

function LivePlan({ draft, t }: { draft: Answers; t: QuizTranslate }) {
  const ready = draft.audience !== null && (draft.businessType !== null || draft.goal !== null);
  return (
    <aside className="qz-side" aria-labelledby="qz-side-title">
      <h2 id="qz-side-title" className="qz-side-title">
        {t(ready ? "sidePlan" : "sideEmpty")}
      </h2>
      {ready ? (
        <ol className="qz-side-list">
          {buildPlan(draft, { hasBusiness: true, listId: null }, t).map((step, i) => (
            <li key={step.tool}>
              <span className="qz-num" aria-hidden="true">
                {i + 1}
              </span>
              {t(step.titleKey, step.values)}
            </li>
          ))}
        </ol>
      ) : (
        <p className="qz-side-text">{t("sideEmptyText")}</p>
      )}
    </aside>
  );
}

function continueLabel(step: QuizStep, last: boolean, draft: Answers): string {
  if (step === "company" && (!isShop(draft) || draft.storefront)) return "findOnGoogle";
  return last ? "seePlan" : "next";
}

export function QuizScreen({ step, answers, progress }: { step: QuizStep; answers: Answers; progress: Progress }) {
  const t = useTranslations("onboarding") as unknown as QuizTranslate;
  const [draft, setDraft] = useState(answers);
  const [error, setError] = useState<AnswerError | null>(null);
  const [pending, startTransition] = useWork();
  const form = useRef<HTMLFormElement>(null);
  const flow = progressFlow(draft, progress);
  const at = Math.max(flow.indexOf(step), 0);
  const { title, sub } = questionText(step, draft, t);

  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>("[aria-invalid='true'], input:not(:disabled)")?.focus();
  }, [error]);

  const send = (action: () => Promise<AnswerError>) => {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const problem = await action();
        if (problem) setError(problem);
      } catch (cause) {
        unstable_rethrow(cause);
        setError("failed");
      }
    });
  };

  return (
    <div className="oml-page ob-screen">
      <header className="ob-top">
        <Logo size={28} color="var(--color-navy)" />
        <div className="qz-top-end">
          <span className="qz-progress">
            {t("progress", { n: at + 1, total: flow.length })}
            <span className="qz-dots" aria-hidden="true">
              {flow.map((name, i) => (
                <i key={name} data-state={i < at ? "done" : i === at ? "current" : "later"} />
              ))}
            </span>
          </span>
          <Link href="/app" className="oml-btn3">
            {t("finishLater")}
          </Link>
        </div>
      </header>
      <div className="qz-layout">
        <main className="qz-main">
          <form
            ref={form}
            className="qz-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              send(() => saveStepAction(step, draft));
            }}
          >
            <div className="qz-head">
              <h1 id={TITLE_ID} className="oml-h1 qz-title">
                {title}
              </h1>
              <p className="oml-p">{sub}</p>
            </div>
            <StepFields
              step={step}
              draft={draft}
              error={error}
              t={t}
              change={(next) => {
                setDraft(next);
                setError(null);
              }}
            />
            {error ? (
              <p id={ERROR_ID} role="alert" className="oml-notice" data-tone="bad">
                {t(`errors.${error}`, { kind: isShop(draft) ? "shop" : "local" })}
              </p>
            ) : null}
            <div className="qz-foot">
              {at > 0 ? (
                <Link href={`/setup/${flow[at - 1]}`} className="oml-btn3">
                  <ArrowLeft size={16} aria-hidden="true" /> {t("back")}
                </Link>
              ) : null}
              <span className="qz-foot-end">
                <button type="button" className="oml-btn3" onClick={() => send(() => skipStepAction(step))}>
                  {t("skip")}
                </button>
                <button type="submit" className="oml-btn" aria-busy={pending}>
                  {t(pending ? "saving" : continueLabel(step, at === flow.length - 1, draft))} <ArrowRight size={16} aria-hidden="true" />
                </button>
              </span>
            </div>
          </form>
        </main>
        <LivePlan draft={draft} t={t} />
      </div>
    </div>
  );
}
