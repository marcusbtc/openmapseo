import Link from "@/features/site/local-link";
import { getTranslations } from "next-intl/server";

import { DOCS, type SlugDoc } from "@/features/site/public";

export async function DocsList({ atual }: { atual?: SlugDoc }) {
  const t = await getTranslations("site");
  return (
    <nav className="docs-list" aria-label={t("docsHub.kicker")}>
      {DOCS.map((slug, index) => (
        <Link key={slug} href={`/docs/${slug}`} aria-current={slug === atual ? "page" : undefined}>
          <span className="m s">{String(index + 1).padStart(2, "0")}</span>
          <span className="h4">{t(`docs.${slug}.title`)}</span>
          <span className="s">{t(`docs.${slug}.lede`)}</span>
        </Link>
      ))}
    </nav>
  );
}
