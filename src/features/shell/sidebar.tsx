"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import Link from "@/ui/app/link";
import { adminRoute } from "@/features/admin/admin";
import { allowedRoute, can, type TeamRole } from "@/platform/auth/roles";
import { REPORT_BUG_PATH, reportBugHref } from "@/features/reports/bug-report/bug-options";
import { AppIcon } from "@/ui/app/icons";
import { Logo } from "@/ui/app/logo";
import { NavSection, type NavGroup } from "./nav-section";
import { AccountMenu, type MenuUser } from "./account-menu";
import { BusinessSwitcher } from "./business-switcher";
import { CommandPalette } from "./command-palette";

type NavTranslator = ReturnType<typeof useTranslations<"app.nav">>;

const MENU_EVENT = "openmapseo-menu";
const COLLAPSED_VALUES = new Set(["collapsed", "recolhido"]);

function isMenuCollapsed(): boolean {
  try {
    return COLLAPSED_VALUES.has(localStorage.getItem("app:menu") ?? "");
  } catch {
    return false;
  }
}

function subscribeToMenu(notify: () => void) {
  window.addEventListener(MENU_EVENT, notify);
  return () => window.removeEventListener(MENU_EVENT, notify);
}

function saveMenu(collapsed: boolean) {
  try {
    localStorage.setItem("app:menu", collapsed ? "collapsed" : "open");
  } catch {
  }
  window.dispatchEvent(new Event(MENU_EVENT));
}

function navGroups(t: NavTranslator): NavGroup[] {
  return [
    {
      id: "start",
      label: null,
      items: [
        { href: "/app", label: t("home"), icon: "home" },
        { href: "/app/locations", label: t("locations"), icon: "mapPins" },
      ],
    },
    {
      id: "groupInfo",
      label: t("groupInfo"),
      items: [
        { href: "/app/profile", label: t("profile"), icon: "pin" },
        { href: "/app/profile-protection", label: t("protection"), icon: "shield" },
        { href: "/app/products", label: t("products"), icon: "package" },
        { href: "/app/services", label: t("services"), icon: "briefcase" },
      ],
    },
    {
      id: "groupProspecting",
      label: t("groupProspecting"),
      items: [
        { href: "/app/leads", label: t("leads"), icon: "leads" },
        { href: "/app/pre-analysis", label: t("pre"), icon: "preAnalysis" },
      ],
    },
    {
      id: "groupAnalysis",
      label: t("groupAnalysis"),
      items: [
        { href: "/app/insights", label: t("profileInsights"), icon: "insights" },
        { href: "/app/grid", label: t("grid"), icon: "grid" },
        { href: "/app/competitors", label: t("competitors"), icon: "store" },
        { href: "/app/reviews", label: t("reviews"), icon: "star" },
        { href: "/app/health", label: t("health"), icon: "activity" },
        { href: "/app/alerts", label: t("alerts"), icon: "alert" },
      ],
    },
    {
      id: "groupResearch",
      label: t("groupResearch"),
      items: [
        { href: "/app/keywords", label: t("keywords"), icon: "search" },
        { href: "/app/questions", label: t("questions"), icon: "question" },
        { href: "/app/keyword-lists", label: t("keywordLists"), icon: "list" },
        { href: "/app/rankings", label: t("rankings"), icon: "trend" },
        { href: "/app/site-audit", label: t("siteAudit"), icon: "gauge" },
        { href: "/app/citations", label: t("citations"), icon: "quote" },
        { href: "/app/domain", label: t("domain"), icon: "globe" },
        { href: "/app/search-console", label: t("searchConsole"), icon: "compass" },
      ],
    },
    {
      id: "groupReports",
      label: t("groupReports"),
      items: [
        { href: "/app/reports", label: t("clientReports"), icon: "file" },
        { href: "/app/clients", label: t("clients"), icon: "users" },
      ],
    },
    {
      id: "groupContent",
      label: t("groupContent"),
      items: [
        { href: "/app/posts", label: t("calendar"), icon: "calendarGrid" },
        { href: "/app/posts/analyze", label: t("posts"), icon: "calendar" },
      ],
    },
    {
      id: "groupAI",
      label: t("groupAI"),
      items: [{ href: "/app/ai-overview", label: t("aiOverview"), icon: "sparkles" }],
    },
    {
      id: "groupSettings",
      label: t("groupSettings"),
      items: [
        { href: "/app/connections", label: t("connections"), icon: "plug" },
        { href: "/app/team", label: t("team"), icon: "users" },
        { href: "/app/brand", label: t("agencyBrand"), icon: "palette" },
        { href: "/app/account", label: t("account"), icon: "settings" },
        { href: "/app/report-bug", label: t("reportBug"), icon: "bug" },
      ],
    },
  ];
}

export function Sidebar({
  plan,
  user,
  admin = false,
  role = "dono",
}: {
  plan: string;
  user: MenuUser;
  admin?: boolean;
  role?: TeamRole;
}) {
  const t = useTranslations("app.nav");
  const pathname = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const collapsed = useSyncExternalStore(subscribeToMenu, isMenuCollapsed, () => false);

  useEffect(() => {
    document.documentElement.dataset.menu = collapsed ? "collapsed" : "open";
  }, [collapsed]);
  const toggle = useCallback(() => {
    saveMenu(!isMenuCollapsed());
  }, []);
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [toggle]);

  useEffect(() => {
    if (!open) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement).closest(".cx-account-menu")) setOpenAt(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [open]);

  const visibleGroups = navGroups(t)
    .map((g) => ({ ...g, items: g.items.filter((it) => (admin || !adminRoute(it.href)) && allowedRoute(role, it.href)) }))
    .filter((g) => g.items.length > 0);
  const openHref = (href: string) => (href === REPORT_BUG_PATH ? reportBugHref(pathname) : href);
  const commandItems = visibleGroups.flatMap((g) => g.items.map((it) => ({ ...it, href: openHref(it.href), group: g.label ?? "" })));
  const matches = (href: string) => (href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`));
  const mostSpecific = visibleGroups
    .flatMap((g) => g.items.map((it) => it.href))
    .filter(matches)
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
    <aside className="cx-side" data-open={open ? "true" : "false"} data-collapsed={collapsed ? "true" : undefined}>
      <button
        type="button"
        className="cx-handle"
        onClick={toggle}
        aria-label={collapsed ? t("expandMenu") : t("collapseMenu")}
        title={`${collapsed ? t("expandMenu") : t("collapseMenu")} (⌘B)`}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <div className="cx-side-top">
        <Link href="/app" className="cx-logo" aria-label={t("homeLabel")}>
          <Logo size={28} />
        </Link>
        <div className="cx-side-top-actions">
          <button
            type="button"
            className="cx-menu-button"
            aria-expanded={open}
            aria-controls="cx-navigation"
            onClick={() => setOpenAt(open ? null : pathname)}
          >
            <AppIcon name={open ? "close" : "menu"} size={20} />
            <span className="cx-only-reader">{open ? t("closeMenu") : t("openMenu")}</span>
          </button>
        </div>
      </div>

      <div
        className="cx-side-body"
        id="cx-navigation"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setOpenAt(null);
        }}
      >
        <BusinessSwitcher
          plan={plan}
          canAdd={can(role, "gerirConta")}
          planHref={allowedRoute(role, "/app/credits") ? "/app/credits" : "/app/account"}
          expand={collapsed ? toggle : undefined}
        />

        <nav aria-label="Open Map SEO" className="cx-nav">
          {visibleGroups.map((group) => (
            <NavSection key={group.id} group={group} current={mostSpecific} openHref={openHref} iconsOnly={collapsed} />
          ))}
        </nav>

        <AccountMenu user={user} admin={admin} />
      </div>
    </aside>
    <CommandPalette items={commandItems} />
    </>
  );
}
