import "server-only";

import { z } from "zod";

import { readPlanSteps } from "@/features/onboarding/open-plan";
import { PLAN_TOOLS, type PlanTool } from "@/features/onboarding/plan";
import { AUDIENCES, GOALS, LOCAL_TYPES, MAX_KEYWORDS, SHOP_TYPES, type QuizStep } from "@/features/onboarding/quiz";
import { dismissPlan, markToolDone, readOnboarding, saveAnswers } from "@/features/onboarding/store";
import { englishTranslator } from "@/platform/i18n/translator";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { requireEveryProfile } from "@/features/account-api/owner";
import { fail } from "@/features/account-api/shared";

const PLAN_TOOL_NAMES = Object.keys(PLAN_TOOLS) as PlanTool[];

const starterPlan = z.object({
  completed: z.boolean(),
  hidden: z.boolean(),
  answers: z.object({ audience: z.string().nullable(), businessType: z.string().nullable(), keywords: z.array(z.string()), goal: z.string().nullable(), city: z.string().nullable() }),
  steps: z.array(z.object({ step: z.string(), title: z.string(), path: z.string(), done: z.boolean() })),
});

async function planView(accountId: string): Promise<z.infer<typeof starterPlan>> {
  const onboarding = await readOnboarding(accountId);
  const { answers, progress, dismissed } = onboarding;
  const t = englishTranslator("onboarding");
  const steps = progress.completed ? await readPlanSteps(accountId, onboarding, t) : [];
  return {
    completed: progress.completed,
    hidden: dismissed,
    answers: { audience: answers.audience, businessType: answers.businessType, keywords: answers.keywords, goal: answers.goal, city: answers.city || null },
    steps: steps.map((step) => ({ step: step.tool, title: t(step.titleKey, step.values), path: step.href, done: step.done })),
  };
}

function sentAnswers(args: Record<string, unknown>): Partial<Record<QuizStep, unknown>> {
  return {
    ...(args.audience ? { who: { audience: args.audience } } : {}),
    ...(args.business_type ? { type: { businessType: args.business_type } } : {}),
    ...(args.keywords ? { offer: { keywords: args.keywords } } : {}),
    ...(args.goal ? { goal: { goal: args.goal } } : {}),
    ...(args.city ? { city: { city: args.city } } : {}),
  };
}

const getStarterPlan = defineAction({
  name: "get_starter_plan",
  description: "The setup answers and the first steps they gave. Free.",
  scope: "read",
  method: "GET",
  path: "/starter-plan",
  input: z.object({}),
  output: starterPlan,
  async run(context) {
    await requireEveryProfile(context);
    return planView(context.accountId);
  },
});

const saveStarterPlan = defineAction({
  name: "save_starter_plan",
  description: "Answer the setup questions, check a step off, or hide the plan on Home. Fields left out keep their value. Add the business with connect_profile. Free.",
  scope: "write",
  method: "POST",
  path: "/starter-plan",
  input: z.object({
    audience: z.enum(AUDIENCES).optional(),
    business_type: z.enum([...LOCAL_TYPES, ...SHOP_TYPES]).optional(),
    keywords: z.array(z.string().min(1).max(80)).min(1).max(MAX_KEYWORDS).optional(),
    goal: z.enum(GOALS).optional(),
    city: z.string().min(2).max(60).optional().describe("Where an agency looks for clients."),
    done_step: z.string().max(40).optional().describe("step from get_starter_plan."),
    hide: z.literal(true).optional(),
  }),
  output: starterPlan,
  async run(context, args) {
    await requireEveryProfile(context);
    const { accountId } = context;
    const sent = sentAnswers(args);
    const step = PLAN_TOOL_NAMES.find((name) => name === args.done_step);
    if (args.done_step && !step) return fail("plano_step");
    if (!Object.keys(sent).length && !step && !args.hide) return fail("plano_nada");
    if (Object.keys(sent).length) {
      const saved = await saveAnswers(accountId, sent, englishTranslator("onboarding")("listName"));
      if (!saved.ok) return fail(`plano_${saved.step}`);
    }
    if (step) await markToolDone(accountId, step);
    if (args.hide) await dismissPlan(accountId);
    return planView(accountId);
  },
});

export const STARTER_PLAN_ACTIONS: AccountAction[] = [getStarterPlan, saveStarterPlan];
