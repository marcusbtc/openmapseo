"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/features/team/scope";

import { QUIZ_STEPS, type AnswerError, type QuizStep } from "./quiz";
import { dismissPlan, markToolDone, saveStep, skipStep, type StepOutcome } from "./store";

function readStepName(raw: unknown): QuizStep {
  return QUIZ_STEPS.find((step) => step === raw) ?? "who";
}

async function listName(): Promise<string> {
  const t = await getTranslations("onboarding");
  return t("listName");
}

function finish(outcome: StepOutcome): AnswerError {
  if (!outcome.ok) return outcome.error;
  revalidatePath("/setup", "layout");
  redirect(`/setup/${outcome.next}`);
}

export async function saveStepAction(step: QuizStep, input: unknown): Promise<AnswerError> {
  const { accountId } = await requirePermission("verTodos");
  return finish(await saveStep(accountId, readStepName(step), input, await listName()));
}

export async function skipStepAction(step: QuizStep): Promise<AnswerError> {
  const { accountId } = await requirePermission("verTodos");
  return finish(await skipStep(accountId, readStepName(step), await listName()));
}

export async function markToolDoneAction(tool: string): Promise<void> {
  const { accountId } = await requirePermission("verTodos");
  await markToolDone(accountId, tool);
  revalidatePath("/app");
}

export async function dismissPlanAction(): Promise<void> {
  const { accountId } = await requirePermission("verTodos");
  await dismissPlan(accountId);
  revalidatePath("/app");
}
