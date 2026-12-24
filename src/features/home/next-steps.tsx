import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";

import type { Translate } from "@/features/health/types";
import Link from "@/ui/app/link";

import { STEPS_SHOWN, type Step } from "./dashboard-model";
import { waitText } from "./waits";

type StepText = { title: string; body: string; action: string; href: string };

export async function NextSteps({ steps, lead }: { steps: Step[]; lead: boolean }) {
  const [t, home, health] = await Promise.all([getTranslations("app.dashboard"), getTranslations("app.home"), getTranslations("app.health")]);
  const textOf = (step: Step): StepText => {
    switch (step.kind) {
      case "wait": {
        const text = waitText(step.wait, home as unknown as Translate, (id) => (health as unknown as Translate)(`item.${id}`));
        return { title: text.titulo, body: text.corpo, action: text.acao, href: step.wait.href };
      }
      case "reviews":
        return { title: t("stepReviews", { n: step.waiting }), body: step.low ? t("stepReviewsLow", { n: step.low }) : t("stepReviewsBody"), action: t("stepReviewsAction"), href: "/app/reviews" };
      case "scan":
        return { title: t("stepScan"), body: t("stepScanBody", { n: step.days }), action: t("stepScanAction"), href: "/app/grid" };
      case "rivals":
        return { title: t("stepRivals"), body: t("stepRivalsBody"), action: t("stepRivalsAction"), href: "/app/competitors" };
    }
  };
  const [first, ...others] = steps.slice(0, STEPS_SHOWN).map(textOf);
  return (
    <section className="oml-card db-steps" aria-labelledby="db-steps-title">
      <h2 id="db-steps-title" className="oml-h2">
        {t("stepsTitle")}
      </h2>
      {first ? (
        <>
          <div className="db-step-first">
            <p className="db-step-title">{first.title}</p>
            <p className="oml-p">{first.body}</p>
            <Link className={lead ? "oml-btn oml-sm" : "oml-btn2 oml-sm"} href={first.href}>
              {first.action}
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
          {others.length ? (
            <ul className="db-step-list">
              {others.map((step) => (
                <li key={step.title}>
                  <Link className="db-step-row" href={step.href}>
                    <span className="db-step-text">
                      <span className="db-step-name">{step.title}</span>
                      <span className="oml-s">{step.body}</span>
                    </span>
                    <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="oml-p">{t("stepsClear")}</p>
      )}
    </section>
  );
}
