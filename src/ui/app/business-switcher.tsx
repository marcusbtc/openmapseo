"use client";

import { Check, ChevronDown, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { setPrimaryAction } from "@/features/businesses/actions";

export type MenuBusiness = { id: string; name: string; city: string | null; primary: boolean };

function businessInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function BusinessSwitcher({
  businesses,
  total,
  plan,
  canSwitch,
  canAdd,
  expand,
  planHref = "/app/account",
}: {
  businesses: MenuBusiness[];
  total: number;
  plan: string;
  canSwitch: boolean;
  canAdd: boolean;
  expand?: () => void;
  planHref?: string;
}) {
  const t = useTranslations("app.nav");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const current = businesses.find((business) => business.primary) ?? null;
  const position = current ? businesses.indexOf(current) + 1 : 0;

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function switchTo(id: string) {
    if (!canSwitch || id === current?.id) {
      setOpen(false);
      return;
    }
    startTransition(async () => {
      const r = await setPrimaryAction(id);
      setFailed(!r.ok);
      if (r.ok) {
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="cx-business" ref={root}>
      <button
        ref={button}
        type="button"
        className="cx-business-button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-busy={pending}
        title={current?.name ?? (total ? t("pickBusiness") : t("noBusiness"))}
        onClick={() => {
          if (expand) {
            expand();
            return;
          }
          setOpen((v) => !v);
        }}
      >
        <span className="cx-business-badge" aria-hidden="true">
          {current ? businessInitials(current.name) : total > 0 ? total : <MapPin size={14} />}
        </span>
        <span className="cx-business-text">
          <span className="cx-business-name">{current?.name ?? (total ? t("pickBusiness") : t("noBusiness"))}</span>
          <span className="cx-business-sub">
            {current ? t("businessOf", { i: position, n: total }) : total ? t("businessCount", { n: total }) : t("connectBusiness")}
          </span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className="cx-business-arrow" />
      </button>

      {open ? (
        <div className="cx-business-menu" id={menuId}>
          {businesses.length ? (
            <ul className="cx-business-list" aria-label={t("businesses")}>
              {businesses.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    className="cx-business-option"
                    aria-current={e.id === current?.id ? "true" : undefined}
                    disabled={pending || (!canSwitch && e.id !== current?.id)}
                    onClick={() => switchTo(e.id)}
                  >
                    <span className="cx-business-option-text">
                      <span className="cx-business-option-name">{e.name}</span>
                      {e.city ? <span className="cx-business-option-sub">{e.city}</span> : null}
                    </span>
                    {e.id === current?.id ? <Check size={16} aria-hidden="true" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cx-business-empty">{t("noBusinessHint")}</p>
          )}
          {failed ? (
            <p role="alert" className="cx-business-error">
              {t("switchFailed")}
            </p>
          ) : null}
          <div className="cx-business-foot">
            {total > businesses.length || total > 1 ? (
              <Link href="/app/locations" className="cx-business-link" onClick={() => setOpen(false)}>
                {t("allBusinesses", { n: total })}
              </Link>
            ) : null}
            {canAdd ? (
              <Link href="/app/connections/businesses" className="cx-business-link" onClick={() => setOpen(false)}>
                <Plus size={14} aria-hidden="true" /> {t("addBusiness")}
              </Link>
            ) : null}
            <Link href={planHref} className="cx-business-plan" onClick={() => setOpen(false)}>
              <span className="cx-workspace-dot" aria-hidden="true" />
              {plan}
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
