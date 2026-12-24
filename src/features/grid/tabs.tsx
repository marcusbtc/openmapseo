import { getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";

export type GridTab = "map" | "scheduled";

const TABS: ReadonlyArray<{ id: GridTab; href: string }> = [
  { id: "map", href: "/app/grid" },
  { id: "scheduled", href: "/app/grid/scheduled" },
];

export async function GridTabs({ current }: { current: GridTab }) {
  const t = await getTranslations("app.grid.tabs");
  return (
    <nav className="oml-seg gr-tabs" aria-label={t("label")} data-grid="tabs">
      {TABS.map((tab) => (
        <Link key={tab.id} href={tab.href} aria-current={current === tab.id ? "page" : undefined}>
          {t(tab.id)}
        </Link>
      ))}
    </nav>
  );
}
