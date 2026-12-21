import { KEYWORDS_MAX } from "@/features/campaigns/keywords";
import { runsPerMonth } from "@/features/campaigns/model";
import { listPrice, PRICE_ITEMS, regularPrice } from "@/features/gbp/prices";
import { gridListCost, levelRate } from "@/features/grid/model";
import { FILL_MONTH_MAX } from "@/features/posts/ai-writer";
import { PROFILES_PER_POST } from "@/features/posts/limits";
import { MAX_ATTEMPTS } from "@/features/posts/schedule-rules";
import { AUTO_RESTORE_DAILY_CAP, PERIOD_DAYS } from "@/features/profile-protection/model";
import { BULK_DRAFT_MAX, PUBLISH_PER_RUN } from "@/features/reviews/limits";
import { PROTECTED_FIELDS } from "@/platform/google-business/location-fields";

const AI_GRID_SAMPLE_POINTS = 9;

export const SLUGS = [
  "pre-analysis",
  "leads",
  "categories",
  "reviews",
  "review-inbox",
  "posts",
  "grid",
  "campaigns",
  "keywords",
  "extension",
  "whatsapp",
  "credits",
  "mcp",
  "health",
  "profile-protection",
  "competitors",
  "citations",
  "reports",
  "alerts",
  "ai-visibility",
] as const;

export type FeatureSlug = (typeof SLUGS)[number];

export const FIGURE_SLUGS = [
  "health",
  "competitors",
  "citations",
  "reports",
  "alerts",
  "campaigns",
  "profile-protection",
  "review-inbox",
  "posts",
] as const satisfies readonly FeatureSlug[];

export type FigureSlug = (typeof FIGURE_SLUGS)[number];

export function hasFigure(slug: FeatureSlug): slug is FigureSlug {
  return (FIGURE_SLUGS as readonly string[]).includes(slug);
}

const RELATED = {
  "pre-analysis": ["leads", "categories"],
  leads: ["pre-analysis"],
  categories: ["grid", "pre-analysis"],
  reviews: ["review-inbox", "whatsapp", "alerts"],
  "review-inbox": ["reviews", "posts", "alerts"],
  posts: ["review-inbox", "reports"],
  grid: ["campaigns", "categories", "keywords", "competitors"],
  campaigns: ["grid", "alerts", "reports"],
  keywords: ["grid"],
  extension: ["mcp"],
  whatsapp: ["reviews"],
  credits: ["pre-analysis"],
  mcp: ["extension"],
  health: ["profile-protection", "citations", "reports"],
  "profile-protection": ["alerts", "health"],
  competitors: ["grid", "keywords", "ai-visibility"],
  citations: ["health"],
  reports: ["health", "alerts"],
  alerts: ["profile-protection", "reviews", "grid"],
  "ai-visibility": ["grid", "competitors", "reports"],
} as const satisfies Record<FeatureSlug, readonly FeatureSlug[]>;

export function eSlug(value: string): value is FeatureSlug {
  return (SLUGS as readonly string[]).includes(value);
}

export function related(slug: FeatureSlug): readonly FeatureSlug[] {
  return RELATED[slug];
}

const SAMPLE_GRID_SIDE = 7;

export const SAMPLE_CAMPAIGN_KEYWORDS = 5;

function campaignNumbers(): Record<string, number> {
  const points = SAMPLE_GRID_SIDE * SAMPLE_GRID_SIDE;
  const grid = gridListCost("standard", points);
  const run = grid * SAMPLE_CAMPAIGN_KEYWORDS;
  const runRegular = regularPrice("gradePonto", points) * SAMPLE_CAMPAIGN_KEYWORDS;
  return {
    keywords: KEYWORDS_MAX,
    size: SAMPLE_GRID_SIDE,
    grid,
    sample: SAMPLE_CAMPAIGN_KEYWORDS,
    run,
    month: Math.ceil(run * runsPerMonth("weekly")),
    runRegular,
    monthRegular: Math.ceil(runRegular * runsPerMonth("weekly")),
  };
}

export function featureNumbers(slug: FeatureSlug): Record<string, number> | null {
  if (slug === "pre-analysis") {
    return { quick: listPrice("preAnaliseRapida"), full: listPrice("preAnaliseCompleta") };
  }
  if (slug === "leads") return { search: listPrice("leads") };
  if (slug === "categories") return { keyword: listPrice("categoriasPalavra") };
  if (slug === "reviews") return { draft: listPrice("rascunhoIaNossa"), batch: listPrice("avaliacoesPor100") };
  if (slug === "grid") {
    return {
      ...levelRate("standard"),
      grid: gridListCost("standard", SAMPLE_GRID_SIDE * SAMPLE_GRID_SIDE),
      premium: levelRate("premium").credits,
      ultra: levelRate("ultra").credits,
    };
  }
  if (slug === "health") return { read: listPrice("saude") };
  if (slug === "competitors") return { search: listPrice("concorrentes"), gap: listPrice("lacunaPalavras") };
  if (slug === "citations") return { check: listPrice("citacoes") };
  if (slug === "ai-visibility") return { check: listPrice("visaoIaBusca"), claude: listPrice("aiAnswerClaude"), perplexity: listPrice("aiAnswerPerplexity"), grid: listPrice("visaoIaBusca", AI_GRID_SAMPLE_POINTS), prompts: listPrice("rascunhoIaNossa") };
  if (slug === "keywords") return { search: listPrice("palavrasLocal") };
  if (slug === "campaigns") return campaignNumbers();
  if (slug === "profile-protection") {
    return {
      monitor: listPrice("monitorMes"),
      auto: listPrice("protecaoMes"),
      monitorRegular: regularPrice("monitorMes"),
      autoRegular: regularPrice("protecaoMes"),
      fields: PROTECTED_FIELDS.length,
      cap: AUTO_RESTORE_DAILY_CAP,
      days: PERIOD_DAYS,
    };
  }
  if (slug === "review-inbox") return { draft: listPrice("rascunhoIaNossa"), drafts: BULK_DRAFT_MAX, publish: PUBLISH_PER_RUN };
  if (slug === "posts") return { draft: listPrice("rascunhoIaNossa"), month: FILL_MONTH_MAX, profiles: PROFILES_PER_POST, attempts: MAX_ATTEMPTS, image: listPrice("postImage") };
  if (slug === "mcp" || slug === "reports" || slug === "alerts") return {};
  return null;
}

export function featureCost(slug: FeatureSlug): Record<string, number> {
  return featureNumbers(slug) ?? {};
}

export function lowestPaidPrice(): number {
  return Math.min(...PRICE_ITEMS.map((item) => listPrice(item)).filter((price) => price > 0));
}
