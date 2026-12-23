import "server-only";

import { normalizeDomain } from "@/features/domain/read";

import { buildPlan, type PlanStep } from "./plan";
import { toolUsed, type Onboarding } from "./store";

type OpenStep = PlanStep & { done: boolean };

export type OpenPlan = { steps: OpenStep[]; done: number };

export async function readPlanSteps(accountId: string, onboarding: Onboarding, t: (key: string) => string): Promise<OpenStep[]> {
  const { answers, progress, business, listId, doneTools } = onboarding;
  const site = business?.site ?? answers.site;
  const ownDomain = site ? normalizeDomain(site) : null;
  return Promise.all(
    buildPlan(answers, { hasBusiness: progress.hasBusiness, listId }, t).map(async (step) => ({
      ...step,
      done: doneTools.includes(step.tool) || (await toolUsed(accountId, step.tool, ownDomain)),
    })),
  );
}

export async function readOpenPlan(accountId: string, onboarding: Onboarding, t: (key: string) => string): Promise<OpenPlan | null> {
  if (!onboarding.progress.completed || onboarding.dismissed) return null;
  const steps = await readPlanSteps(accountId, onboarding, t);
  const done = steps.filter((step) => step.done).length;
  return done < steps.length ? { steps, done } : null;
}
