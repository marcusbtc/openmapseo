"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CornerDownLeft, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { withBusiness } from "@/ui/app/business-address";
import { useCurrentBusiness } from "@/ui/app/business-context";
import { useBusinessChoice } from "@/features/businesses/current-business";
import { AppIcon } from "@/ui/app/icons";
import { findEntries, type CommandEntry, type CommandNavItem } from "./command-entries";

const OPEN_EVENT = "openmapseo-command-open";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function usePaletteState() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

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

  return { open, query, setQuery, activeIndex, setActiveIndex, closePalette };
}

function CommandGroup({
  label,
  shown,
  entries,
  activeIndex,
  setActiveIndex,
  activate,
  listId,
}: {
  label: string;
  shown: CommandEntry[];
  entries: CommandEntry[];
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  activate: (entry: CommandEntry) => void;
  listId: string;
}) {
  if (shown.length === 0) return null;
  return (
    <div className="cx-cmd-group">
      <p className="cx-cmd-group-label">{label}</p>
      {shown.map((entry) => {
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
              {entry.kind === "business" || entry.subtitle ? <span className="cx-cmd-item-sub">{entry.subtitle}</span> : null}
            </span>
            {selected ? <CornerDownLeft size={16} aria-hidden="true" className="cx-cmd-enter" /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function CommandPalette({ items }: { items: CommandNavItem[] }) {
  const t = useTranslations("app.nav");
  const router = useRouter();
  const { open, query, setQuery, activeIndex, setActiveIndex, closePalette } = usePaletteState();
  const { businesses, current } = useCurrentBusiness();
  const { choose, choosing, failed } = useBusinessChoice(closePalette);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = prevOverflow;
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [open]);

  const entries = useMemo(
    () => findEntries({ items, businesses, query, businessFallback: t("businesses") }),
    [businesses, items, query, t],
  );

  function activate(entry: CommandEntry) {
    if (entry.kind === "page" && entry.href) {
      closePalette();
      router.push(withBusiness(entry.href, current?.id ?? null));
      return;
    }
    if (entry.kind === "business" && entry.businessId) {
      if (entry.businessId === current?.id) {
        closePalette();
        return;
      }
      choose(entry.businessId);
    }
  }

  if (!open) return null;

  const pageEntries = entries.filter((e) => e.kind === "page");
  const businessEntries = entries.filter((e) => e.kind === "business");

  const groupProps = { entries, activeIndex, setActiveIndex, activate, listId };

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
          <Search size={20} aria-hidden="true" className="cx-cmd-search-icon" />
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

        <div className="cx-cmd-body" id={listId} role="listbox" aria-busy={choosing}>
          {failed ? (
            <p role="alert" className="cx-business-error">
              {t("switchFailed")}
            </p>
          ) : null}
          {entries.length === 0 ? (
            <p className="cx-cmd-none">{t("commandEmpty")}</p>
          ) : (
            <>
              <CommandGroup label={t("commandGroupPages")} shown={pageEntries} {...groupProps} />
              <CommandGroup label={t("commandGroupBusinesses")} shown={businessEntries} {...groupProps} />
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
