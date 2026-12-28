import { Check } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { dismissPlanAction, markToolDoneAction } from "@/features/onboarding/actions";
import type { QuizTranslate } from "@/features/onboarding/copy";
import type { OpenPlan } from "@/features/onboarding/open-plan";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

export async function PlanCard({ plan }: { plan: OpenPlan }) {
  const t = (await getTranslations("onboarding")) as unknown as QuizTranslate;
  const next = plan.steps.findIndex((step) => !step.done);
  return (
    <section className="oml-card oml-compact" aria-labelledby="in-plan-h">
      <div className="oml-row in-plan-head">
        <h2 id="in-plan-h" className="oml-h2">{t("home.title")}</h2>
        <span className="oml-s">{t("home.progress", { done: plan.done, total: plan.steps.length })}</span>
        <span className="oml-row in-plan-end">
          <Link className="oml-btn3 oml-sm" href="/setup/plan">
            {t("home.answers")}
          </Link>
          <ActionForm action={dismissPlanAction}>
            <PendingButton className="oml-btn3 oml-sm">
              {t("home.hide")}
            </PendingButton>
          </ActionForm>
        </span>
      </div>
      <ol>
        {plan.steps.map((step, i) => {
          const title = t(step.titleKey, step.values);
          return (
            <li key={step.tool} className="oml-li in-step">
              <span className="in-step-num" data-state={step.done ? "done" : i === next ? "current" : "later"} aria-hidden="true">
                {step.done ? <Check size={16} /> : i + 1}
              </span>
              <div className="oml-col in-step-text">
                <span className="in-strong">{title}</span>
                <span className="oml-s">{t(step.done ? "home.done" : step.prefilled ? "hintFilled" : `hints.${step.tool}`)}</span>
              </div>
              {step.done ? null : (
                <span className="oml-row in-plan-actions">
                  {step.tool === "connect" ? null : (
                    <ActionForm action={markToolDoneAction.bind(null, step.tool)}>
                      <PendingButton className="oml-btn3 oml-sm" aria-label={t("home.markDoneLabel", { step: title })}>
                        {t("home.markDone")}
                      </PendingButton>
                    </ActionForm>
                  )}
                  <Link className="oml-btn2 oml-sm" href={step.href} aria-label={`${t("open")}: ${title}`}>
                    {t("open")}
                  </Link>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
