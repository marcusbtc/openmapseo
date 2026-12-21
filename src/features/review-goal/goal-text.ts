import { readGoalInput, reviewGoal, type GoalInputError } from "./goal";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type GoalTemplates = {
  neededOne: string;
  neededMany: string;
  already: string;
  impossible: string;
  first: string;
  errors: Record<GoalInputError, string>;
};

export type GoalAnswer = { ok: boolean; number: string | null; text: string };

const SLOTS = { rating: "{rating}", target: "{target}", total: "{total}" };

export function goalTemplates(t: Translate): GoalTemplates {
  return {
    neededOne: t("needed", { n: 1, ...SLOTS }),
    neededMany: t("needed", { n: 2, ...SLOTS }),
    already: t("already", { rating: SLOTS.rating, target: SLOTS.target }),
    impossible: t("impossible"),
    first: t("first"),
    errors: { rating: t("errors.rating"), count: t("errors.count"), target: t("errors.target") },
  };
}

function filled(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => values[name] ?? slot);
}

export function goalAnswer(raw: Parameters<typeof readGoalInput>[0], templates: GoalTemplates, locale: string): GoalAnswer {
  const read = readGoalInput(raw);
  if (!read.ok) return { ok: false, number: null, text: templates.errors[read.error] };
  const { rating, count, target } = read.input;
  if (count === 0) return { ok: true, number: null, text: templates.first };
  const { needed } = reviewGoal(read.input);
  if (needed === null) return { ok: true, number: null, text: templates.impossible };
  const decimal = (value: number) => value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const values = { rating: decimal(rating), target: decimal(target), total: (count + needed).toLocaleString(locale) };
  if (needed === 0) return { ok: true, number: null, text: filled(templates.already, values) };
  return { ok: true, number: needed.toLocaleString(locale), text: filled(needed === 1 ? templates.neededOne : templates.neededMany, values) };
}
