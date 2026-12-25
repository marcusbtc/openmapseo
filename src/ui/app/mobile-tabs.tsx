"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { AppIcon, type IconName } from "@/ui/app/icons";
import { MenuLink } from "@/ui/app/menu-link";

const TABS: Array<{ href: string; labelKey: "tabHome" | "tabGrid" | "reviews" | "calendar"; icon: IconName }> = [
  { href: "/app", labelKey: "tabHome", icon: "home" },
  { href: "/app/grid", labelKey: "tabGrid", icon: "grid" },
  { href: "/app/reviews", labelKey: "reviews", icon: "star" },
  { href: "/app/posts", labelKey: "calendar", icon: "calendar" },
];

function currentTab(pathname: string, href: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function MobileTabs() {
  const t = useTranslations("app.nav");
  const pathname = usePathname() ?? "";
  return (
    <nav className="cx-tabs" aria-label={t("tabs")}>
      {TABS.map((tab) => {
        const active = currentTab(pathname, tab.href);
        return (
          <MenuLink key={tab.href} href={tab.href} className="cx-tab" aria-current={active ? "page" : undefined}>
            <AppIcon name={tab.icon} size={20} />
            <span>{t(tab.labelKey)}</span>
          </MenuLink>
        );
      })}
    </nav>
  );
}
