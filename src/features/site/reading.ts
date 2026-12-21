import type { Locale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { localizedPath } from "./locale-route";
import { publicRoutes } from "./public";
import type { FeatureSlug } from "./resources";
import type { SlugPost } from "./slugs";

const RANK_HIGHER = "/blog/rank-higher-on-google-maps";
const CHECK_RANKING = "/blog/check-google-maps-ranking";
const AUDIT = "/blog/profile-audit-checklist";
const COMPLETE = "/blog/complete-your-profile";
const CATEGORY = "/blog/pick-a-category";
const REPLY = "/blog/approve-the-reply";
const CALCULATOR = "/tools/review-goal";

const FEATURE_READING: Record<FeatureSlug, readonly string[]> = {
  "pre-analysis": [AUDIT],
  leads: [AUDIT],
  categories: [CATEGORY],
  reviews: [REPLY, CALCULATOR],
  "review-inbox": [REPLY, CALCULATOR],
  posts: [COMPLETE],
  grid: [CHECK_RANKING, RANK_HIGHER],
  campaigns: [CHECK_RANKING, RANK_HIGHER],
  keywords: [CHECK_RANKING, RANK_HIGHER],
  extension: ["/docs/extension"],
  credits: ["/pricing"],
  mcp: ["/docs/agent-setup", "/docs/mcp"],
  health: [AUDIT, COMPLETE],
  "profile-protection": [COMPLETE],
  competitors: [RANK_HIGHER],
  citations: [COMPLETE],
  reports: [AUDIT],
  alerts: [REPLY],
  "ai-visibility": [COMPLETE],
};

const POST_READING: Record<SlugPost, readonly string[]> = {
  "rank-higher-on-google-maps": [CHECK_RANKING, CATEGORY, REPLY],
  "check-google-maps-ranking": ["/features/grid", RANK_HIGHER, AUDIT],
  "profile-audit-checklist": ["/features/health", COMPLETE, CATEGORY],
  "complete-your-profile": ["/features/health", AUDIT, CATEGORY],
  "pick-a-category": ["/features/categories", "/features/grid", RANK_HIGHER],
  "approve-the-reply": ["/features/review-inbox", CALCULATOR, RANK_HIGHER],
};

const NAME_KEYS: Readonly<Record<string, string>> = {
  "/": "site.links.home",
  "/demo": "site.links.demo",
  "/features": "site.links.features",
  "/pricing": "site.links.pricing",
  "/docs": "site.links.docs",
  "/blog": "site.links.blog",
  "/tools/review-goal": "site.links.reviewGoal",
  "/privacy": "site.legal.privacy.title",
  "/terms": "site.legal.terms.title",
};

const SECTION_NAMES: Readonly<Record<string, (slug: string) => string>> = {
  features: (slug) => `site.items.${slug}.name`,
  docs: (slug) => `site.docs.${slug}.title`,
  blog: (slug) => `blog.posts.${slug}.title`,
};

const KIND_KEYS: Readonly<Record<string, string>> = {
  docs: "links.docs",
  blog: "reading.guide",
  tools: "reading.tool",
};

export type ReadingLink = { href: string; kind: string | null; title: string };

export function featureReading(slug: FeatureSlug): readonly string[] {
  return FEATURE_READING[slug];
}

export function postReading(slug: SlugPost): readonly string[] {
  return POST_READING[slug];
}

export function pageName(route: string, locale: Locale): string | null {
  if (!publicRoutes().includes(route)) return null;
  const [, section = "", slug = ""] = route.split("/");
  const key = NAME_KEYS[route] ?? SECTION_NAMES[section]?.(slug);
  if (!key) return null;
  const cut = key.lastIndexOf(".");
  return translator(locale, key.slice(0, cut))(key.slice(cut + 1));
}

export function readingLink(route: string, locale: Locale): ReadingLink | null {
  const name = pageName(route, locale);
  if (!name) return null;
  const href = localizedPath(route, locale);
  const [, section = "", slug] = route.split("/");
  const site = translator(locale, "site");
  if (section === "features" && slug) return { href, kind: name, title: site(`items.${slug}.title`) };
  const kind = KIND_KEYS[section];
  return { href, kind: kind && slug ? site(kind) : null, title: name };
}
