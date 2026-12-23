import { hasOptions, isShop, prospecting, type Answers, type BusinessType, type Goal } from "./quiz";

export const PLAN_TOOLS = {
  connect: "/setup/company",
  grid: "/app/grid",
  services: "/app/services",
  products: "/app/products",
  posts: "/app/posts",
  health: "/app/health",
  competitors: "/app/competitors",
  reviews: "/app/reviews",
  reviewCard: "/app/review-card",
  ai: "/app/ai-overview",
  leads: "/app/leads",
  preAnalysis: "/app/pre-analysis",
  proposals: "/app/prospect-proposals",
  keywords: "/app/keywords",
  rivalSite: "/app/domain",
  ownSite: "/app/domain",
  rankings: "/app/rankings",
  siteAudit: "/app/site-audit",
} as const;

export type PlanTool = keyof typeof PLAN_TOOLS;

export type PlanStep = { tool: PlanTool; href: string; prefilled: boolean; titleKey: string; values: Record<string, string> };

type Translator = (key: string) => string;

const TYPE_TOOL: Partial<Record<BusinessType, PlanTool>> = {
  food: "posts",
  dent: "services",
  health: "services",
  beauty: "posts",
  home: "services",
  auto: "services",
  law: "services",
  retail: "products",
};

const NEEDS_NO_BUSINESS: readonly PlanTool[] = ["leads", "preAnalysis", "proposals", "rivalSite"];

export function planGoal(answers: Answers): Goal {
  return answers.goal ?? (isShop(answers) ? "nearby" : "rank");
}

function planTools(answers: Answers): PlanTool[] {
  if (prospecting(answers)) return ["leads", "preAnalysis", "proposals"];
  const typeTool = (answers.businessType && TYPE_TOOL[answers.businessType]) || "health";
  const goal = planGoal(answers);
  if (goal === "nearby") return ["keywords", "leads", "rivalSite"];
  if (goal === "rivals") return ["leads", "rivalSite", "ownSite"];
  if (goal === "site") return ["rankings", "siteAudit", "rivalSite"];
  if (goal === "reviews") return ["reviews", "reviewCard", "grid"];
  if (goal === "ai") return ["ai", typeTool, "grid"];
  return ["grid", typeTool, "competitors"];
}

function query(path: string, values: Record<string, string | null | undefined>): string {
  const filled = Object.entries(values).flatMap(([key, value]) => (value ? [[key, value]] : []));
  return filled.length ? `${path}?${new URLSearchParams(filled)}` : path;
}

function toolHref(tool: PlanTool, answers: Answers, leadTerm: string, listId: string | null): string {
  const path = PLAN_TOOLS[tool];
  const keyword = answers.keywords[0];
  if (tool === "grid") return keyword ? query(path, { q: keyword, list: listId }) : path;
  if (tool === "keywords") return query(path, { service: keyword });
  if (tool === "rankings") return query(path, { q: keyword });
  if (tool === "ai") return keyword ? query(path, { q: [keyword, answers.city].filter(Boolean).join(" ") }) : path;
  if (tool === "leads") return query(path, { term: leadTerm, city: answers.city });
  if (tool === "ownSite") return query(path, { d: answers.site });
  return path;
}

function titleKey(tool: PlanTool, answers: Answers): string {
  if (tool === "leads") return prospecting(answers) ? "plan.prospects" : "plan.stores";
  const fromType = answers.businessType && TYPE_TOOL[answers.businessType] === tool;
  return fromType ? `types.${answers.businessType}.step` : `plan.${tool}`;
}

export function buildPlan(answers: Answers, context: { hasBusiness: boolean; listId: string | null }, t: Translator): PlanStep[] {
  const keyword = answers.keywords[0] ?? "";
  const leadTerm = prospecting(answers) ? (hasOptions(answers.businessType) ? t(`types.${answers.businessType}.lead`) : "") : keyword;
  const values = {
    keyword,
    hasKeyword: keyword ? "yes" : "no",
    city: answers.city,
    hasCity: answers.city ? "yes" : "no",
    term: leadTerm,
    hasTerm: leadTerm ? "yes" : "no",
    area: answers.businessType === "home" ? "neighborhoods" : "streets",
    kind: isShop(answers) ? "shop" : "local",
  };
  const step = (tool: PlanTool): PlanStep => {
    const href = toolHref(tool, answers, leadTerm, context.listId);
    return { tool, href, prefilled: href.includes("?"), titleKey: titleKey(tool, answers), values };
  };
  const tools = planTools(answers);
  if (context.hasBusiness || tools.every((tool) => NEEDS_NO_BUSINESS.includes(tool))) return tools.map(step);
  return (["connect", ...tools.slice(0, 2)] as PlanTool[]).map(step);
}

const QUICK_ORDER: Record<Goal, PlanTool[]> = {
  lead: ["leads", "grid"],
  rank: ["grid", "competitors"],
  reviews: ["reviews", "grid"],
  ai: ["grid", "keywords"],
  nearby: ["keywords", "leads"],
  rivals: ["leads", "competitors"],
  site: ["keywords", "competitors"],
};

export function sortForGoal<T extends { href: string }>(tools: readonly T[], goal: Goal | null): T[] {
  if (!goal) return [...tools];
  const first = QUICK_ORDER[goal].map((tool) => PLAN_TOOLS[tool] as string);
  const place = (href: string) => (first.includes(href) ? first.indexOf(href) : first.length);
  return [...tools].sort((a, b) => place(a.href) - place(b.href));
}
