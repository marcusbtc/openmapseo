import { getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";

import "./ai-overview.css";

export type AiTab = "checks" | "grid" | "prompts";

const TABS: ReadonlyArray<{ id: AiTab; href: string }> = [
  { id: "checks", href: "/app/ai-overview" },
  { id: "grid", href: "/app/ai-overview/grid" },
  { id: "prompts", href: "/app/ai-overview/prompts" },
];

export async function AiTabs({ current }: { current: AiTab }) {
  const t = await getTranslations("app.aiOverview.tabs");
  return (
    <nav className="oml-seg ai-tabs" aria-label={t("label")}>
      {TABS.map((tab) => (
        <Link key={tab.id} href={tab.href} aria-current={current === tab.id ? "page" : undefined}>
          {t(tab.id)}
        </Link>
      ))}
    </nav>
  );
}
