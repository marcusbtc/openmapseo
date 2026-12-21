import { SCREENS } from "@/demo/components/screens";
import { translator } from "@/platform/i18n/translator";
import { eTool } from "@/features/site/public";
import { DOCS, POSTS, eDoc, ePost } from "@/features/site/slugs";
import { eSlug, SLUGS } from "@/features/site/resources";

export function ogTitleFor(route: string, locale: string): string | null {
  const t = (namespace: string, key: string, values?: Record<string, string | number>) => translator(locale, namespace)(key, values);
  const [first = "", second, extra] = route.split("/").filter(Boolean);
  if (extra !== undefined) return null;
  if (!first) return t("site.landing", "title");
  if (first === "pricing" && !second) return t("ceu", "precoTitle");
  if (first === "privacy" && !second) return t("site.legal.privacy", "title");
  if (first === "terms" && !second) return t("site.legal.terms", "title");
  if (first === "login" && !second) return t("acesso", "loginTitle");
  if (first === "signup" && !second) return t("acesso", "signupTitle");
  if (first === "demo") return !second || (SCREENS as readonly string[]).includes(second) ? t("nav", "demo") : null;
  if (first === "features") {
    if (!second) return t("site.hub", "title", { count: SLUGS.length });
    return eSlug(second) ? t(`site.items.${second}`, "title") : null;
  }
  if (first === "docs") {
    if (!second) return t("site.docsHub", "title", { count: DOCS.length });
    return eDoc(second) ? t(`site.docs.${second}`, "title") : null;
  }
  if (first === "tools") return second && eTool(second) ? t("site.tools.reviewGoal", "title") : null;
  if (first === "blog") {
    if (!second) return t("blog", "title", { count: POSTS.length });
    return ePost(second) ? t(`blog.posts.${second}`, "title") : null;
  }
  return null;
}
