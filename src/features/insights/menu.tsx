"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";

import Link from "@/ui/app/link";

export type ItemMenu = { href: string; text: string; current: boolean };

export function MenuInsights({ label, value, aria, small, items }: { label?: string; value: string; aria: string; small?: boolean; items: ItemMenu[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        el.open = false;
        el.querySelector("summary")?.focus();
        return;
      }
      if (!el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className={`ins-menu${small ? " ins-menu--small" : ""}`}>
      <summary className={small ? "oml-btn2 oml-sm" : "oml-btn2"}>
        <span className="cx-only-reader">{aria}</span>
        <span className="ins-menu-text" aria-hidden="true">
          {label ? <span className="ins-menu-label">{label}</span> : null}
          <span className="ins-menu-value">{value}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <ul className="ins-menu-list">
        {items.map((it) => (
          <li key={it.href}>
            <Link
              className="ins-menu-item"
              href={it.href}
              scroll={false}
              aria-current={it.current ? "true" : undefined}
              onClick={() => {
                if (ref.current) ref.current.open = false;
              }}
            >
              {it.text}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
