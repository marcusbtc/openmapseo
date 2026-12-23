import { cleanKeyword } from "@/features/campaigns/keywords";
import { validSite } from "@/features/agency/brand-model";
import { readMapsLink } from "@/features/gbp/maps";

export const AUDIENCES = ["own", "many", "shop", "agency"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const LOCAL_TYPES = ["food", "dent", "health", "beauty", "home", "auto", "law", "retail", "other"] as const;
export const SHOP_TYPES = ["fashion", "decor", "cosmetics", "tech", "grocery", "pet", "otherShop"] as const;
export type LocalType = (typeof LOCAL_TYPES)[number];
export type ShopType = (typeof SHOP_TYPES)[number];
export type BusinessType = LocalType | ShopType;

export const GOALS = ["lead", "rank", "reviews", "ai", "nearby", "rivals", "site"] as const;
export type Goal = (typeof GOALS)[number];

export const QUIZ_STEPS = ["who", "type", "offer", "goal", "city", "company"] as const;
export type QuizStep = (typeof QUIZ_STEPS)[number];

export const MAX_KEYWORDS = 3;
const NAME_MAX = 120;
const CITY_MAX = 60;
const LINK_MAX = 2000;

export type Answers = {
  audience: Audience | null;
  businessType: BusinessType | null;
  keywords: string[];
  goal: Goal | null;
  businessName: string;
  city: string;
  site: string;
  mapsLink: string;
  storefront: boolean;
};

export type AnswerError = "choose" | "keywords" | "tooMany" | "name" | "city" | "site" | "link" | "balance" | "failed";

export const NO_ANSWERS: Answers = { audience: null, businessType: null, keywords: [], goal: null, businessName: "", city: "", site: "", mapsLink: "", storefront: false };

export function isShop(answers: Answers): boolean {
  return answers.audience === "shop";
}

export function prospecting(answers: Answers): boolean {
  return answers.audience === "agency" && answers.goal === "lead";
}

export function typesFor(answers: Answers): BusinessType[] {
  return [...(isShop(answers) ? SHOP_TYPES : LOCAL_TYPES)];
}

export function hasOptions(type: BusinessType | null): type is Exclude<BusinessType, "other" | "otherShop"> {
  return type !== null && type !== "other" && type !== "otherShop";
}

export function goalsFor(answers: Answers): Goal[] {
  if (isShop(answers)) return ["nearby", "rivals", "site"];
  return answers.audience === "agency" ? ["lead", "rank", "reviews", "ai"] : ["rank", "reviews", "ai"];
}

export function quizFlow(answers: Answers, hasOtherBusiness: boolean): QuizStep[] {
  if (prospecting(answers)) return ["who", "goal", "type", "city"];
  const start: QuizStep[] = answers.audience === "agency" ? ["who", "goal", "type", "offer"] : ["who", "type", "offer", "goal"];
  return hasOtherBusiness ? start : [...start, "company"];
}

function readMember<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find((option) => option === value) ?? null;
}

const readText = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

export function readKeywords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Map<string, string>();
  for (const raw of value) {
    const keyword = cleanKeyword(raw);
    if (keyword && !seen.has(keyword.toLowerCase())) seen.set(keyword.toLowerCase(), keyword);
  }
  return [...seen.values()];
}

export function settle(before: Answers, after: Answers): Answers {
  const businessType = readMember(typesFor(after), after.businessType);
  return {
    ...after,
    businessType,
    goal: readMember(goalsFor(after), after.goal),
    keywords: businessType === before.businessType ? after.keywords : [],
  };
}

export type StepResult = { ok: true; answers: Answers } | { ok: false; error: AnswerError };

function readCompany(before: Answers, input: Record<string, unknown>): StepResult {
  const businessName = readText(input.businessName, NAME_MAX);
  const city = readText(input.city, CITY_MAX);
  const mapsLink = readText(input.mapsLink, LINK_MAX);
  const storefront = input.storefront === true;
  const rawSite = readText(input.site, 200);
  const site = rawSite ? validSite(rawSite) : "";
  if (mapsLink && !readMapsLink(mapsLink)) return { ok: false, error: "link" };
  if (!mapsLink && businessName.length < 2) return { ok: false, error: "name" };
  if (site === null) return { ok: false, error: "site" };
  if (!mapsLink && city.length < 2) return { ok: false, error: "city" };
  return { ok: true, answers: { ...before, businessName, city, mapsLink, site, storefront } };
}

export function readStep(step: QuizStep, before: Answers, raw: unknown): StepResult {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (step === "who") {
    const audience = readMember(AUDIENCES, input.audience);
    return audience ? { ok: true, answers: settle(before, { ...before, audience }) } : { ok: false, error: "choose" };
  }
  if (step === "type") {
    const businessType = readMember(typesFor(before), input.businessType);
    return businessType ? { ok: true, answers: settle(before, { ...before, businessType }) } : { ok: false, error: "choose" };
  }
  if (step === "goal") {
    const goal = readMember(goalsFor(before), input.goal);
    return goal ? { ok: true, answers: { ...before, goal } } : { ok: false, error: "choose" };
  }
  if (step === "offer") {
    const keywords = readKeywords(input.keywords);
    if (keywords.length > MAX_KEYWORDS) return { ok: false, error: "tooMany" };
    return keywords.length ? { ok: true, answers: { ...before, keywords } } : { ok: false, error: "keywords" };
  }
  if (step === "city") {
    const city = readText(input.city, CITY_MAX);
    return city.length >= 2 ? { ok: true, answers: { ...before, city } } : { ok: false, error: "city" };
  }
  return readCompany(before, input);
}

export type Progress = { step: string; completed: boolean; ownsBusiness: boolean; hasBusiness: boolean };

export function progressFlow(answers: Answers, progress: Progress): QuizStep[] {
  return quizFlow(answers, progress.hasBusiness && !progress.ownsBusiness);
}

function answered(step: QuizStep, answers: Answers, progress: Progress): boolean {
  if (step === "who") return answers.audience !== null;
  if (step === "type") return answers.businessType !== null;
  if (step === "offer") return answers.keywords.length > 0;
  if (step === "goal") return answers.goal !== null;
  if (step === "city") return answers.city !== "";
  return progress.ownsBusiness;
}

export function nextStep(step: QuizStep, answers: Answers, progress: Progress): QuizStep | "plan" {
  const flow = progressFlow(answers, progress);
  const later = flow.slice(flow.indexOf(step) + 1);
  const next = progress.completed ? later.find((candidate) => !answered(candidate, answers, progress)) : later[0];
  return next ?? "plan";
}

const START_PATHS = ["business", "ai"];
const PLAN_PATHS = ["ready", "buffer"];

export function isSetupPath(path: string): boolean {
  return [...QUIZ_STEPS, "plan", ...START_PATHS, ...PLAN_PATHS].includes(path);
}

export function setupRedirect(path: string, answers: Answers, progress: Progress, started: boolean): string | null {
  const flow = progressFlow(answers, progress);
  const current = flow.find((step) => step === progress.step) ?? flow[0];
  const resume = progress.completed ? "/setup/plan" : `/setup/${current}`;
  if (START_PATHS.includes(path)) return progress.completed || (!started && progress.hasBusiness) ? "/app" : resume;
  if (PLAN_PATHS.includes(path)) return resume;
  if (path === "plan") return progress.completed ? null : resume;
  return (flow as string[]).includes(path) ? null : resume;
}
