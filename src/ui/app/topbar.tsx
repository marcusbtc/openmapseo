"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, Coins, Search } from "lucide-react";

import { useCurrentBusiness } from "@/features/businesses/business-context";
import { AppIcon } from "@/ui/app/icons";
import Link from "@/ui/app/link";
import { openCommandPalette } from "@/ui/app/command-palette";
import { routeFor } from "@/ui/app/routes";

function businessInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "·";
  return trimmed.charAt(0).toUpperCase();
}

export function Topbar({
  creditsLabel,
  canPurchase = true,
  creditsHref = "/app/purchase",
}: {
  creditsLabel: string;
  canPurchase?: boolean;
  creditsHref?: string;
}) {
  const pathname = usePathname() ?? "/app";
  const t = useTranslations("app");
  const { current } = useCurrentBusiness();
  const route = routeFor(pathname);
  const rootLabel = route.groupKey ? t(route.groupKey) : "Open Map SEO";

  return (
    <header className="cx-topbar" aria-label={t("nav.brand")}>
      <div className="cx-topbar-left">
        <span className="cx-topbar-icon" aria-hidden="true">
          <AppIcon name={route.icon} size={15} />
        </span>
        <span className="cx-topbar-root">{rootLabel}</span>
        <ChevronRight size={13} strokeWidth={2} className="cx-topbar-sep" aria-hidden="true" />
        <span className="cx-topbar-current">{t(route.labelKey)}</span>
      </div>

      <div className="cx-topbar-right">
        {current ? (
          <Link href="/app/profile" className="cx-topbar-biz" title={current.name}>
            <span className="cx-topbar-biz-dot" aria-hidden="true">
              {businessInitial(current.name)}
            </span>
            <span className="cx-topbar-biz-name">{current.name}</span>
          </Link>
        ) : null}

        <button
          type="button"
          className="cx-topbar-search"
          onClick={openCommandPalette}
          aria-label={t("nav.commandOpen")}
          title={`${t("nav.commandOpen")} (⌘K)`}
        >
          <Search size={14} strokeWidth={1.9} aria-hidden="true" />
          <span className="cx-topbar-search-label">{t("nav.commandOpen")}</span>
          <kbd className="cx-topbar-kbd" aria-hidden="true">⌘K</kbd>
        </button>

        {canPurchase ? (
          <Link href={creditsHref} className="cx-topbar-credits">
            <Coins size={14} strokeWidth={1.9} aria-hidden="true" />
            <span>{creditsLabel}</span>
          </Link>
        ) : (
          <span className="cx-topbar-credits cx-topbar-credits--static">
            <Coins size={14} strokeWidth={1.9} aria-hidden="true" />
            <span>{creditsLabel}</span>
          </span>
        )}
      </div>
    </header>
  );
}
