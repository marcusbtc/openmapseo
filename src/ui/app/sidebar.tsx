"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { BetaBadge } from "@/ui/app/beta-badge";
import { adminRoute } from "@/features/admin/admin";
import { allowedRoute, type TeamRole } from "@/features/team/roles";
import { AppIcon, type IconName } from "@/ui/app/icons";
import { Logo } from "@/ui/app/logo";
import { AccountMenu, type MenuUser } from "@/ui/app/account-menu";
import { BusinessSwitcher, type MenuBusiness } from "@/ui/app/business-switcher";
import { CommandPalette } from "@/ui/app/command-palette";

type Item = { href: string; label: string; icon: IconName };
type NavGroup = { label: string | null; items: Item[] };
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
      label: null,
      items: [
        { href: "/app", label: t("home"), icon: "home" },
        { href: "/app/locations", label: t("locations"), icon: "mapPins" },
      ],
    },
    {
      label: t("groupInfo"),
      items: [
        { href: "/app/profile", label: t("profile"), icon: "pin" },
        { href: "/app/profile-protection", label: t("protection"), icon: "shield" },
        { href: "/app/products", label: t("products"), icon: "package" },
        { href: "/app/services", label: t("services"), icon: "briefcase" },
        { href: "/app/categories", label: t("categories"), icon: "tags" },
      ],
    },
    {
      label: t("groupAnalysis"),
      items: [
        { href: "/app/insights", label: t("profileInsights"), icon: "insights" },
        { href: "/app/pre-analysis", label: t("pre"), icon: "preAnalysis" },
        { href: "/app/leads", label: t("leads"), icon: "leads" },
        { href: "/app/grid", label: t("grid"), icon: "grid" },
        { href: "/app/campaigns", label: t("campaigns"), icon: "repeat" },
        { href: "/app/competitors", label: t("competitors"), icon: "store" },
        { href: "/app/reviews", label: t("reviews"), icon: "star" },
        { href: "/app/health", label: t("health"), icon: "activity" },
        { href: "/app/alerts", label: t("alerts"), icon: "alert" },
      ],
    },
    {
      label: t("groupResearch"),
      items: [
        { href: "/app/keywords", label: t("keywords"), icon: "search" },
        { href: "/app/keyword-lists", label: t("keywordLists"), icon: "list" },
        { href: "/app/rankings", label: t("rankings"), icon: "trend" },
        { href: "/app/site-audit", label: t("siteAudit"), icon: "gauge" },
        { href: "/app/citations", label: t("citations"), icon: "quote" },
        { href: "/app/domain", label: t("domain"), icon: "globe" },
        { href: "/app/search-console", label: t("searchConsole"), icon: "compass" },
      ],
    },
    {
      label: t("groupReports"),
      items: [
        { href: "/app/reports", label: t("clientReports"), icon: "file" },
        { href: "/app/clients", label: t("clients"), icon: "users" },
        { href: "/app/prospect-proposals", label: t("proposals"), icon: "proposal" },
      ],
    },
    {
      label: t("groupContent"),
      items: [
        { href: "/app/posts", label: t("calendar"), icon: "calendarGrid" },
        { href: "/app/posts/analyze", label: t("posts"), icon: "calendar" },
      ],
    },
    {
      label: t("groupAI"),
      items: [{ href: "/app/ai-overview", label: t("aiOverview"), icon: "sparkles" }],
    },
    {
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
  businesses = { list: [], total: 0, canSwitch: false, canAdd: false },
}: {
  plan: string;
  user: MenuUser;
  admin?: boolean;
  role?: TeamRole;
  businesses?: { list: MenuBusiness[]; total: number; canSwitch: boolean; canAdd: boolean };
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
  const commandItems = visibleGroups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.label ?? "" })));
  const matches = (href: string) => (href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`));
  const mostSpecific = visibleGroups
    .flatMap((g) => g.items.map((it) => it.href))
    .filter(matches)
    .sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === mostSpecific;
  const navIcon = (i: Item["icon"]): ReactNode => (
    <span className="cx-nav-icon">
      <AppIcon name={i} size={18} />
    </span>
  );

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
        <ChevronLeft size={14} strokeWidth={2.5} aria-hidden="true" />
      </button>
      <div className="cx-side-top">
        <Link href="/app" className="cx-logo" aria-label={t("homeLabel")}>
          <Logo size={28} />
          <span className="cx-logo-sub">{t("brand")}</span>
        </Link>
        <div className="cx-side-top-actions">
          <button
            type="button"
            className="cx-menu-button"
            aria-expanded={open}
            aria-controls="cx-navigation"
            onClick={() => setOpenAt(open ? null : pathname)}
          >
            <AppIcon name={open ? "close" : "menu"} size={22} />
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
          businesses={businesses.list}
          total={businesses.total}
          plan={plan}
          canSwitch={businesses.canSwitch}
          canAdd={businesses.canAdd}
          planHref={allowedRoute(role, "/app/credits") ? "/app/credits" : "/app/account"}
          expand={collapsed ? toggle : undefined}
        />

        <nav aria-label="Open Map SEO" className="cx-nav">
          {visibleGroups.map((g, i) => (
            <div key={i} className="cx-nav-group">
              {g.label ? <p className="cx-nav-label">{g.label}</p> : null}
              <ul>
                {g.items.map((it) => (
                  <li key={it.href}>
                    <Link href={it.href} className="cx-nav-item" aria-label={collapsed ? it.label : undefined} title={collapsed ? it.label : undefined} aria-current={isActive(it.href) ? "page" : undefined}>
                      {navIcon(it.icon)}
                      <span>{it.label}</span>
                      {adminRoute(it.href) ? <BetaBadge /> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <AccountMenu user={user} admin={admin} />
      </div>
    </aside>
    <CommandPalette items={commandItems} businesses={businesses.list} canSwitch={businesses.canSwitch} />
    </>
  );
}
