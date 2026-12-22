"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CornerDownLeft, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

import { setPrimaryAction } from "@/features/businesses/actions";
import { AppIcon, type IconName } from "@/ui/app/icons";
import type { MenuBusiness } from "@/ui/app/business-switcher";

export type CommandNavItem = {
  href: string;
  label: string;
  group: string;
  icon: IconName;
};

type CommandEntry = {
  id: string;
  kind: "page" | "business";
  label: string;
  subtitle: string;
  icon: IconName;
  href?: string;
  businessId?: string;
  primary?: boolean;
};

const OPEN_EVENT = "openmapseo-command-open";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function CommandPalette({
  items,
  businesses,
  canSwitch,
}: {
  items: CommandNavItem[];
  businesses: MenuBusiness[];
  canSwitch: boolean;
}) {
  const t = useTranslations("app.nav");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const titleId = useId();

  const closePalette = () => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          if (prev) {
            setQuery("");
            setActiveIndex(0);
            return false;
          }
          return true;
        });
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
        setQuery("");
        setActiveIndex(0);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOpenEvent);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const entries = useMemo<CommandEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const pages: CommandEntry[] = items
      .filter((it) => !q || it.label.toLowerCase().includes(q) || it.group.toLowerCase().includes(q) || it.href.toLowerCase().includes(q))
      .map((it) => ({
        id: `page:${it.href}`,
        kind: "page",
        label: it.label,
        subtitle: it.group,
        icon: it.icon,
        href: it.href,
      }));
    const biz: CommandEntry[] = canSwitch
      ? businesses
          .filter((b) => !q || b.name.toLowerCase().includes(q) || (b.city ?? "").toLowerCase().includes(q))
          .map((b) => ({
            id: `biz:${b.id}`,
            kind: "business",
            label: b.name,
            subtitle: b.city ?? t("businesses"),
            icon: "mapPins",
            businessId: b.id,
            primary: b.primary,
          }))
      : [];
    return [...pages, ...biz];
  }, [businesses, canSwitch, items, query, t]);

  function activate(entry: CommandEntry) {
    if (entry.kind === "page" && entry.href) {
      closePalette();
      router.push(entry.href);
      return;
    }
    if (entry.kind === "business" && entry.businessId) {
      if (entry.primary) {
        closePalette();
        return;
      }
      startTransition(async () => {
        const result = await setPrimaryAction(entry.businessId!);
        if (result.ok) {
          closePalette();
          router.refresh();
        }
      });
    }
  }

  if (!open) return null;

  const pageEntries = entries.filter((e) => e.kind === "page");
  const businessEntries = entries.filter((e) => e.kind === "business");

  return (
    <div
      className="cx-cmd-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closePalette();
      }}
    >
      <div className="cx-cmd" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId} className="cx-only-reader">
          {t("commandOpen")}
        </h2>
        <div className="cx-cmd-head">
          <Search size={18} strokeWidth={1.8} aria-hidden="true" className="cx-cmd-search-icon" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={entries[activeIndex] ? `${listId}-${entries[activeIndex].id}` : undefined}
            className="cx-cmd-query"
            placeholder={t("commandPlaceholder")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => (entries.length ? (prev + 1) % entries.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => (entries.length ? (prev - 1 + entries.length) % entries.length : 0));
              } else if (e.key === "Enter" && entries[activeIndex]) {
                e.preventDefault();
                activate(entries[activeIndex]);
              }
            }}
          />
          <button type="button" className="cx-cmd-close" onClick={closePalette} aria-label={t("commandClose")}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="cx-cmd-body" id={listId} role="listbox" aria-busy={pending}>
          {entries.length === 0 ? (
            <p className="cx-cmd-none">{t("commandEmpty")}</p>
          ) : (
            <>
              {pageEntries.length > 0 ? (
                <div className="cx-cmd-group">
                  <p className="cx-cmd-group-label">{t("commandGroupPages")}</p>
                  {pageEntries.map((entry) => {
                    const idx = entries.indexOf(entry);
                    const selected = idx === activeIndex;
                    return (
                      <button
                        key={entry.id}
                        id={`${listId}-${entry.id}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className="cx-cmd-item"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => activate(entry)}
                      >
                        <span className="cx-cmd-item-icon">
                          <AppIcon name={entry.icon} size={16} />
                        </span>
                        <span className="cx-cmd-item-text">
                          <span className="cx-cmd-item-label">{entry.label}</span>
                          {entry.subtitle ? <span className="cx-cmd-item-sub">{entry.subtitle}</span> : null}
                        </span>
                        {selected ? <CornerDownLeft size={14} aria-hidden="true" className="cx-cmd-enter" /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {businessEntries.length > 0 ? (
                <div className="cx-cmd-group">
                  <p className="cx-cmd-group-label">{t("commandGroupBusinesses")}</p>
                  {businessEntries.map((entry) => {
                    const idx = entries.indexOf(entry);
                    const selected = idx === activeIndex;
                    return (
                      <button
                        key={entry.id}
                        id={`${listId}-${entry.id}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className="cx-cmd-item"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => activate(entry)}
                      >
                        <span className="cx-cmd-item-icon">
                          <AppIcon name={entry.icon} size={16} />
                        </span>
                        <span className="cx-cmd-item-text">
                          <span className="cx-cmd-item-label">{entry.label}</span>
                          <span className="cx-cmd-item-sub">{entry.subtitle}</span>
                        </span>
                        {selected ? <CornerDownLeft size={14} aria-hidden="true" className="cx-cmd-enter" /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="cx-cmd-foot">
          <span>{t("commandHint")}</span>
          <kbd className="cx-cmd-kbd">Esc</kbd>
        </div>
      </div>
    </div>
  );
}
