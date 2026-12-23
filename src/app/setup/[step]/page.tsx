import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { PlanScreen } from "@/features/onboarding/plan-screen";
import { isSetupPath, QUIZ_STEPS, setupRedirect } from "@/features/onboarding/quiz";
import { QuizScreen } from "@/features/onboarding/quiz-screen";
import { readOnboarding } from "@/features/onboarding/store";
import { hasPermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

type Params = { params: Promise<{ step: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const [t, { step }] = await Promise.all([getTranslations("onboarding"), params]);
  const name = QUIZ_STEPS.find((known) => known === step);
  return { title: name ? `${t(`answers.${name}`)} · ${t("metaTitle")}` : t("metaTitle") };
}

export default async function SetupStepPage({ params }: Params) {
  const user = await requireUser();
  const { step } = await params;
  if (!isSetupPath(step)) notFound();
  if (!(await hasPermission("verTodos"))) redirect("/app");
  const onboarding = await readOnboarding(user.accountId);
  const { answers, progress, started } = onboarding;
  const target = setupRedirect(step, answers, progress, started);
  if (target) redirect(target);
  const question = QUIZ_STEPS.find((known) => known === step);
  return question ? <QuizScreen key={question} step={question} answers={answers} progress={progress} /> : <PlanScreen onboarding={onboarding} />;
}
