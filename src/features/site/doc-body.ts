import { getTranslations } from "next-intl/server";

import { entryPrice } from "@/features/billing/fee-text";
import { publicRepoUrl } from "@/features/site/legal";
import type { SlugDoc } from "@/features/site/public";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export async function docBody(slug: SlugDoc): Promise<string> {
  const t = (await getTranslations("site.docs")) as unknown as Translate;
  if (slug === "self-host") {
    const repo = publicRepoUrl();
    return repo ? t("self-host.body", { repo }) : t("self-host.bodySoon");
  }
  if (slug === "getting-started") return t("getting-started.body", { from: await entryPrice() });
  return t(`${slug}.body`);
}
