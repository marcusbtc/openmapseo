import { getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";

export async function CitationTabs({ current }: { current: "check" | "build" }) {
  const t = await getTranslations("app.citationTracker");
  return (
    <nav className="oml-seg" aria-label={t("tabsLabel")}>
      <Link href="/app/citations" aria-current={current === "check" ? "page" : undefined} scroll={false}>
        {t("tabCheck")}
      </Link>
      <Link href="/app/citations/build" aria-current={current === "build" ? "page" : undefined} scroll={false}>
        {t("tabBuild")}
      </Link>
    </nav>
  );
}
