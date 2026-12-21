"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type FeatureTab = { id: string; label: string; content: ReactNode };

const ADVANCE_MS = 6000;

function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function FeatureTabs({ label, tabs }: { label: string; tabs: FeatureTab[] }) {
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(false);
  const base = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tabs.length < 2 || prefersStill() || !box.current) return;
    const observer = new IntersectionObserver(([entry]) => setAuto(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [tabs.length]);

  useEffect(() => {
    if (!auto) return;
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % tabs.length), ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [auto, active, tabs.length]);

  const choose = (index: number, focus: boolean) => {
    setAuto(false);
    setActive(index);
    if (focus) buttons.current[index]?.focus();
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    choose((active + step + tabs.length) % tabs.length, true);
  };

  return (
    <div ref={box} className="feature-tabs" data-auto={auto ? "true" : "false"} onPointerEnter={() => setAuto(false)}>
      <div className="feature-tab-list" role="tablist" aria-label={label} onKeyDown={onKey}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${tab.id}`}
            aria-selected={index === active}
            aria-controls={`${base}-panel-${tab.id}`}
            tabIndex={index === active ? 0 : -1}
            className="feature-tab"
            onClick={() => choose(index, false)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${base}-panel-${tab.id}`}
          aria-labelledby={`${base}-tab-${tab.id}`}
          className="feature-tab-panel"
          hidden={index !== active}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
