"use client";

import { ChevronsUpDown, LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { signOut } from "@/features/access/actions";
import { roleLinks } from "@/features/admin/admin";
import { ProtectedEmailText } from "@/features/site/protected-email";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { LanguageItems } from "./language-items";
import { useLanguageChoice } from "./language-switch";

export type MenuUser = { name: string; email: string; photo: string | null };

function userInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function Avatar({ u, size = 36 }: { u: MenuUser; size?: number }) {
  return u.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={u.photo} alt="" className="cx-avatar" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="cx-avatar cx-avatar--initials" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {userInitials(u.name)}
    </span>
  );
}

const MENU_ITEMS = [
  { href: "/app/account", labelKey: "myAccount", icon: UserRound },
  { href: "/app/settings", labelKey: "preferences", icon: Settings },
] as const;

export function AccountMenu({ user, admin = false }: { user: MenuUser; admin?: boolean }) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const t = useTranslations("app.nav");
  const language = useLanguageChoice(useLocale());

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    function closeOnOutsidePointer(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className="cx-account" ref={root}>
      {open ? (
        <div className="cx-account-menu" role="menu" id={id} aria-label={t("accountMenuLabel")} ref={menu} onKeyDown={moveFocus}>
          <div className="cx-account-menu-top" role="presentation">
            <Avatar u={user} size={40} />
            <span className="cx-account-menu-who">
              <span className="cx-account-name">{user.name}</span>
              <ProtectedEmailText className="cx-account-email" address={user.email} />
            </span>
          </div>
          {roleLinks(MENU_ITEMS, admin).map(({ href, labelKey, icon: I }) => (
            <Link key={href} href={href} role="menuitem" className="cx-account-item" onClick={() => setOpen(false)}>
              <I size={18} strokeWidth={1.9} aria-hidden="true" />
              {t(labelKey)}
            </Link>
          ))}
          <LanguageItems
            selected={language.selected}
            label={t("language")}
            onChoose={(locale) => {
              setOpen(false);
              language.choose(locale);
            }}
          />
          <span className="cx-account-sep" role="separator" />
          <form action={signOut} onSubmit={() => setSigningOut(true)}>
            <button type="submit" role="menuitem" className="cx-account-item cx-account-item--logout" aria-disabled={signingOut}>
              <LogOut size={18} strokeWidth={1.9} aria-hidden="true" />
              {signingOut ? t("signingOut") : t("signOut")}
            </button>
          </form>
        </div>
      ) : null}
      <button
        ref={button}
        type="button"
        className="cx-account-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((a) => !a)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Avatar u={user} />
        <span className="cx-account-who">
          <span className="cx-account-name">{user.name}</span>
          <ProtectedEmailText className="cx-account-email" address={user.email} />
        </span>
        <ChevronsUpDown size={16} strokeWidth={2} aria-hidden="true" className="cx-account-arrow" />
        <span className="cx-only-reader">{t("accountMenuOpen")}</span>
      </button>
    </div>
  );
}
