"use client";

import { ChevronRight, ChevronsUpDown, Globe, LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { signOut } from "@/features/access/actions";
import { roleLinks } from "@/features/admin/admin";
import { ProtectedEmailText } from "@/features/site/protected-email";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { LANGUAGE_NAMES, LanguageItems, clickedByKeyboard } from "@/ui/app/language-items";
import { useLanguageChoice } from "@/ui/app/language-switch";
import { ActionForm } from "@/ui/state/action-form";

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

type MenuView = "closed" | "main" | "language";

const FIRST_ITEM = "[role^=menuitem]";
const LANGUAGE_ROW = "[data-language-row]";
const CHECKED_LANGUAGE = '[aria-checked="true"]';

export function AccountMenu({ user, admin = false }: { user: MenuUser; admin?: boolean }) {
  const [view, setView] = useState<MenuView>("closed");
  const [signingOut, setSigningOut] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusOnShow = useRef<string | null>(null);
  const id = useId();
  const t = useTranslations("app.nav");
  const language = useLanguageChoice(useLocale());
  const open = view !== "closed";

  function show(next: MenuView, focus: string | null = null) {
    focusOnShow.current = focus;
    setView(next);
  }

  useEffect(() => {
    if (view === "closed") return;
    const target = focusOnShow.current ? menu.current?.querySelector<HTMLElement>(focusOnShow.current) : null;
    (target ?? menu.current)?.focus();
  }, [view]);

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePointer(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setView("closed");
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" && view === "main") {
      e.preventDefault();
      setView("closed");
      button.current?.focus();
    } else if (view === "language" && (e.key === "Escape" || e.key === "ArrowLeft")) {
      e.preventDefault();
      show("main", LANGUAGE_ROW);
    } else if (e.key === "ArrowRight" && items[i]?.matches(LANGUAGE_ROW)) {
      e.preventDefault();
      show("language", CHECKED_LANGUAGE);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[i <= 0 ? items.length - 1 : i - 1]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Tab") {
      setView("closed");
    }
  }

  return (
    <div className="cx-account" ref={root}>
      {open ? (
        <div className="cx-account-menu" role="menu" id={id} tabIndex={-1} aria-label={view === "language" ? t("language") : t("accountMenuLabel")} ref={menu} onKeyDown={moveFocus}>
          {view === "language" ? (
            <LanguageItems
              selected={language.selected}
              label={t("language")}
              onBack={(byKeyboard) => show("main", byKeyboard ? LANGUAGE_ROW : null)}
              onChoose={(locale) => {
                setView("closed");
                button.current?.focus();
                language.choose(locale);
              }}
            />
          ) : (
            <>
              <ProtectedEmailText className="cx-account-email" address={user.email} />
              {roleLinks(MENU_ITEMS, admin).map(({ href, labelKey, icon: I }) => (
                <Link key={href} href={href} role="menuitem" className="cx-account-item" onClick={() => setView("closed")}>
                  <I size={16} aria-hidden="true" />
                  {t(labelKey)}
                </Link>
              ))}
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                data-language-row=""
                className="cx-account-item"
                onClick={(e) => show("language", clickedByKeyboard(e) ? CHECKED_LANGUAGE : null)}
              >
                <Globe size={16} aria-hidden="true" />
                {t("language")}
                <span className="cx-account-value">{LANGUAGE_NAMES[language.selected]}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <span className="cx-account-sep" role="separator" />
              <ActionForm action={signOut} onSubmit={() => setSigningOut(true)}>
                <button type="submit" role="menuitem" className="cx-account-item" aria-disabled={signingOut}>
                  <LogOut size={16} aria-hidden="true" />
                  {signingOut ? t("signingOut") : t("signOut")}
                </button>
              </ActionForm>
            </>
          )}
        </div>
      ) : null}
      <button
        ref={button}
        type="button"
        className="cx-account-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => (open ? setView("closed") : show("main", clickedByKeyboard(e) ? FIRST_ITEM : null))}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            show("main", FIRST_ITEM);
          }
        }}
      >
        <Avatar u={user} size={32} />
        <span className="cx-account-name">{user.name}</span>
        <ChevronsUpDown size={16} aria-hidden="true" className="cx-account-arrow" />
        <span className="cx-only-reader">{t("accountMenuOpen")}</span>
      </button>
    </div>
  );
}
