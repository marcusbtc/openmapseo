"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import Link from "@/features/site/local-link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Nav } from "@/demo/components/nav";
import { LanguagePicker } from "@/demo/components/language-picker";

export function SiteMenu({ signIn, begin, signedIn = false }: { signIn: string; begin: string; signedIn?: boolean }) {
  const t = useTranslations("nav");
  const path = usePathname();
  const locale = useLocale();
  const [state, setState] = useState({ open: false, path, locale });
  const open = state.open && state.path === path && state.locale === locale;

  useEffect(() => {
    if (!open) return;
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") setState({ open: false, path, locale });
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, path, locale]);

  return (
    <>
      <Link className="cta cta-nav cta-nav-bar" href={signedIn ? "/app" : "/login"}>
        {signedIn ? t("openApp") : signIn}
      </Link>
      <button
        type="button"
        className="menu-button"
        aria-expanded={open}
        aria-controls="menu-vitrine"
        onClick={() => setState({ open: !open, path, locale })}
      >
        {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        <span className="sr">{open ? t("closeMenu") : t("openMenu")}</span>
      </button>
      <div className="top-actions" id="menu-vitrine" data-open={open ? "true" : "false"}>
        <Nav />
        <div className="top-right">
          <LanguagePicker />
          {signedIn ? null : (
            <Link className="cta cta-nav cta-nav-menu" href="/login">
              {signIn}
            </Link>
          )}
          <Link className="top-start" href={signedIn ? "/app" : "/signup"}>
            {signedIn ? t("openApp") : begin}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </>
  );
}
