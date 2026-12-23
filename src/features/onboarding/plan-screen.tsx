import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { Logo } from "@/ui/app/logo";

import { answerText, type QuizTranslate } from "./copy";
import { buildPlan } from "./plan";
import { isShop, progressFlow, prospecting } from "./quiz";
import type { Onboarding } from "./store";

export async function PlanScreen({ onboarding }: { onboarding: Onboarding }) {
  const t = (await getTranslations("onboarding")) as unknown as QuizTranslate;
  const { answers, progress, business, listId } = onboarding;
  const steps = buildPlan(answers, { hasBusiness: progress.hasBusiness, listId }, t);
  const typed = progress.ownsBusiness && business !== null && !business.found && !prospecting(answers) && (!isShop(answers) || answers.storefront);
  return (
    <div className="oml-page ob-screen">
      <header className="ob-top">
        <Logo size={28} color="var(--color-navy)" />
        <Link href="/app" className="oml-btn3">
          {t("goHome")}
        </Link>
      </header>
      <div className="qz-layout" data-plan="">
        <main className="qz-main">
          <div className="qz-form">
            <div className="qz-head">
              <h1 className="oml-h1 qz-title">{t("planTitle")}</h1>
              <p className="oml-p">{t("planSub")}</p>
            </div>
            <ol className="oml-card oml-flush qz-plan">
              {steps.map((step, i) => (
                <li key={step.tool} className="qz-plan-step">
                  <span className="qz-num" data-state={i === 0 ? "current" : "later"} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="qz-option-text">
                    <span className="qz-option-title">{t(step.titleKey, step.values)}</span>
                    <span className="qz-option-sub">{t(step.prefilled ? "hintFilled" : `hints.${step.tool}`)}</span>
                  </span>
                  <Link href={step.href} className={i === 0 ? "oml-btn" : "oml-btn3"}>
                    {t(i === 0 ? "start" : "open")}
                    {i === 0 ? <ArrowRight size={16} aria-hidden="true" /> : null}
                  </Link>
                </li>
              ))}
            </ol>
            {typed ? (
              <p className="oml-notice" data-tone="warn">
                <span>
                  {t("typedBusiness")} <Link href="/setup/company">{t("typedBusinessFix")}</Link>
                </span>
              </p>
            ) : null}
          </div>
        </main>
        <aside className="qz-side" aria-labelledby="qz-side-title">
          <h2 id="qz-side-title" className="qz-side-title">
            {t("answersTitle")}
          </h2>
          <dl className="qz-answers">
            {progressFlow(answers, progress).map((step) => {
              const value = answerText(step, answers, business, t);
              const label = t(`answers.${step}`);
              return (
                <div key={step}>
                  <dt>{label}</dt>
                  <dd>{value || t("unanswered")}</dd>
                  <dd>
                    <Link href={`/setup/${step}`} aria-label={t(value ? "changeAnswer" : "giveAnswer", { answer: label })}>
                      {t(value ? "change" : "answer")}
                    </Link>
                  </dd>
                </div>
              );
            })}
          </dl>
        </aside>
      </div>
    </div>
  );
}
