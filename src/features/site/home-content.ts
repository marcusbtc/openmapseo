import { activeDiscount, discountDate } from "@/features/billing/discount";
import { PROFILES_PER_POST } from "@/features/posts/limits";

import { CLAIM_GRID_SIDE, healthPrice, sampleGridPrice } from "./price-claims";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export const HOME_MENU = ["menuGrid", "menuCompetitors", "menuKeywords", "menuHealth", "menuReviews", "menuPosts", "menuLeads"] as const;

export const HOME_WORKS = ["gbp", "maps", "search"] as const;

export const OPEN_SOURCE_POINTS = ["openPoint1", "openPoint2", "openPoint3"] as const;

export const HOME_STEPS = [1, 2, 3] as const;

export const HOME_FAQ = [1, 2, 3, 4, 5, 6] as const;

export const SAMPLE_PROFILES = [
  ["Padaria do Largo", "Vale Verde", false],
  ["Padaria do Largo", "Centro", true],
  ["Padaria do Largo", "Jardim", false],
  ["Café do Largo", "Vale Verde", false],
] as const;

export function selfHostCommands(repo: string): string[] {
  return [`git clone ${repo} openmapseo`, "cd openmapseo", "docker compose up -d"];
}

function priceAnswer(t: Translate, locale: string, now: Date): string {
  const discount = activeDiscount(now);
  const health = healthPrice(discount);
  const grid = sampleGridPrice(discount);
  const values = { health: health.regular, grid: grid.regular, size: CLAIM_GRID_SIDE };
  if (!discount || health.launch === null || grid.launch === null) return t("faq5a", values);
  return t("faq5aLaunch", { ...values, launchHealth: health.launch, launchGrid: grid.launch, date: discountDate(discount.until, locale) });
}

export function faqAnswer(t: Translate, item: (typeof HOME_FAQ)[number], context: { locale: string; repo: string | null; now: Date }): string {
  if (item === 5) return priceAnswer(t, context.locale, context.now);
  if (item === 2) return t("faq2a", { profiles: PROFILES_PER_POST });
  if (item === 6 && !context.repo) return t("faq6aSoon");
  return t(`faq${item}a`);
}
