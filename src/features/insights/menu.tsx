"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export type ItemMenu = { href: string; texto: string; atual: boolean };

export function MenuInsights({ rotulo, valor, aria, small, items }: { rotulo?: string; valor: string; aria: string; small?: boolean; items: ItemMenu[] }) {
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
      <summary className={small ? "oml-btn2 oml-sm" : "oml-btn2"} aria-label={aria}>
        <span className="ins-menu-text">
          {rotulo ? <span className="ins-menu-label">{rotulo}</span> : null}
          <span className="ins-menu-value">{valor}</span>
        </span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </summary>
      <ul className="ins-menu-list">
        {items.map((it) => (
          <li key={it.href}>
            <Link
              className="ins-menu-item"
              href={it.href}
              scroll={false}
              aria-current={it.atual ? "true" : undefined}
              onClick={() => {
                if (ref.current) ref.current.open = false;
              }}
            >
              {it.texto}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
