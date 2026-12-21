import { SAMPLE_HEALTH_SCORE } from "@/demo/health";
import { PROFILES_PER_POST } from "@/features/posts/limits";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export const HOME_MENU = ["menuGrid", "menuCompetitors", "menuKeywords", "menuHealth", "menuReviews", "menuPosts", "menuLeads"] as const;

export const HOME_WORKS = ["gbp", "maps", "search"] as const;

export const OPEN_SOURCE_POINTS = ["openPoint1", "openPoint2", "openPoint3"] as const;

export const HOME_STEPS = [1, 2, 3] as const;

export const HOME_FAQ = [2, 3, 4, 5, 6, 7, 8, 1] as const;

export const SAMPLE_PROFILES = [
  ["Padaria do Largo", "Vale Verde", false],
  ["Padaria do Largo", "Centro", true],
  ["Padaria do Largo", "Jardim", false],
  ["Café do Largo", "Vale Verde", false],
] as const;

export const SAMPLE_PROFILE_SCORES = [SAMPLE_HEALTH_SCORE, 81, 64, 90] as const;

export function selfHostCommands(repo: string): string[] {
  return [`git clone ${repo} openmapseo`, "cd openmapseo", "docker compose up -d"];
}

export function faqAnswer(t: Translate, item: (typeof HOME_FAQ)[number]): string {
  if (item === 2) return t("faq2a", { profiles: PROFILES_PER_POST });
  return t(`faq${item}a`);
}
