import { KEYWORDS_MAX } from "@/features/campaigns/keywords";
import { CENTER_REACH_KM } from "@/features/grid/grid-center";
import { LEVEL_DEPTH, STANDARD_DEPTH } from "@/features/grid/model";
import { FILL_MONTH_MAX } from "@/features/posts/ai-writer";
import { PROFILES_PER_POST } from "@/features/posts/limits";
import { MAX_ATTEMPTS } from "@/features/posts/schedule-rules";
import { AUTO_RESTORE_DAILY_CAP } from "@/features/profile-protection/model";
import { BULK_DRAFT_MAX, PUBLISH_PER_RUN } from "@/features/reviews/limits";
import { PROTECTED_FIELDS } from "@/platform/google-business/location-fields";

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

const GRID_FIGURE_SLUGS: ReadonlySet<FeatureSlug> = new Set(["grid", "categories", "pre-analysis", "keywords"]);

export function hasGridFigure(slug: FeatureSlug): boolean {
  return GRID_FIGURE_SLUGS.has(slug);
}

export function hasFigure(slug: FeatureSlug): slug is FigureSlug {
  return (FIGURE_SLUGS as readonly string[]).includes(slug);
}

const RELATED = {
  "pre-analysis": ["leads", "categories"],
  leads: ["pre-analysis", "keywords", "reports"],
  categories: ["grid", "pre-analysis"],
  reviews: ["review-inbox", "alerts"],
  "review-inbox": ["reviews", "posts", "alerts"],
  posts: ["review-inbox", "reports"],
  grid: ["campaigns", "categories", "keywords", "competitors"],
  campaigns: ["grid", "alerts", "reports"],
  keywords: ["grid", "campaigns", "competitors"],
  extension: ["mcp", "pre-analysis"],
  credits: ["pre-analysis", "mcp"],
  mcp: ["extension", "alerts", "reports"],
  health: ["profile-protection", "citations", "reports"],
  "profile-protection": ["alerts", "health"],
  competitors: ["grid", "keywords", "ai-visibility"],
  citations: ["health", "profile-protection"],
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

const FACTS: Partial<Record<FeatureSlug, Readonly<Record<string, number>>>> = {
  grid: { reach: CENTER_REACH_KM, depth: STANDARD_DEPTH, ultra: LEVEL_DEPTH.ultra },
  campaigns: { keywords: KEYWORDS_MAX },
  "profile-protection": { fields: PROTECTED_FIELDS.length, cap: AUTO_RESTORE_DAILY_CAP },
  "review-inbox": { drafts: BULK_DRAFT_MAX, publish: PUBLISH_PER_RUN },
  posts: { month: FILL_MONTH_MAX, profiles: PROFILES_PER_POST, attempts: MAX_ATTEMPTS },
};

export function featureFacts(slug: FeatureSlug): Readonly<Record<string, number>> {
  return FACTS[slug] ?? {};
}
