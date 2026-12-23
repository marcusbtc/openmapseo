import { hasOptions, isShop, prospecting, type Answers, type Goal, type QuizStep } from "./quiz";

export type QuizTranslate = ((key: string, values?: Record<string, string | number>) => string) & { raw: (key: string) => unknown };

export function lensOf(answers: Answers): string {
  return prospecting(answers) ? "prospect" : (answers.audience ?? "own");
}

export function keywordOptions(answers: Answers, t: QuizTranslate): string[] {
  if (!hasOptions(answers.businessType)) return [];
  const options = t.raw(`types.${answers.businessType}.options`);
  return options && typeof options === "object" ? Object.values(options).map(String) : [];
}

export function questionText(step: QuizStep, answers: Answers, t: QuizTranslate): { title: string; sub: string } {
  const lens = lensOf(answers);
  const options = hasOptions(answers.businessType) ? "yes" : "no";
  if (step === "offer") {
    const general = isShop(answers) || (answers.audience === "agency" && options === "yes");
    return { title: general ? t("question.offer", { lens }) : t(`types.${answers.businessType ?? "other"}.question`, { lens }), sub: t("sub.offer", { options }) };
  }
  return { title: t(`question.${step}`, { lens }), sub: t(`sub.${step}`, { lens }) };
}

export function goalText(goal: Goal, answers: Answers, t: QuizTranslate): { title: string; sub: string } {
  const own = answers.audience !== "agency";
  const keyword = own ? (answers.keywords[0] ?? "") : "";
  const values = { keyword, hasKeyword: keyword ? "yes" : "no", area: own && answers.businessType === "home" ? "neighborhoods" : "streets" };
  const sub = goal === "reviews" && own ? t(`types.${answers.businessType ?? "other"}.reviews`) : t(`goals.${goal}.sub`, values);
  return { title: t(`goals.${goal}.title`, values), sub };
}

export function answerText(step: QuizStep, answers: Answers, business: { name: string; city: string | null; address: string | null } | null, t: QuizTranslate): string {
  if (step === "who") return answers.audience ? t(`audiences.${answers.audience}.title`) : "";
  if (step === "type") return answers.businessType ? t(`types.${answers.businessType}.name`) : "";
  if (step === "offer") return answers.keywords.join(", ");
  if (step === "goal") return answers.goal ? goalText(answers.goal, answers, t).title : "";
  if (step === "city") return answers.city;
  return business ? [business.name, business.address ?? business.city].filter(Boolean).join(" · ") : "";
}
