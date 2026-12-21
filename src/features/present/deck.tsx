"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type DeckLabels = { previous: string; next: string; fullscreen: string; exit: string; counter: string; position: string; keys: string };

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"]);
const BACK_KEYS = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"]);
const SWIPE = 50;

export function PresentDeck({ slides, labels, backHref, header }: { slides: ReactNode[]; labels: DeckLabels; backHref: string; header: ReactNode }) {
  const total = slides.length;
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const go = useCallback((next: number) => setIndex(Math.max(0, Math.min(total - 1, next))), [total]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void root.current?.requestFullscreen?.().catch(() => undefined);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "BUTTON" || target.tagName === "A") && (event.key === " " || event.key === "Enter")) return;
      if (NEXT_KEYS.has(event.key)) {
        event.preventDefault();
        setIndex((i) => Math.min(total - 1, i + 1));
      } else if (BACK_KEYS.has(event.key)) {
        event.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (event.key === "Home") {
        event.preventDefault();
        setIndex(0);
      } else if (event.key === "End") {
        event.preventDefault();
        setIndex(total - 1);
      } else if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        toggleFullscreen();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total, toggleFullscreen]);

  return (
    <div ref={root} className="pr" data-present="" data-slide={index + 1}>
      <header className="pr-bar">
        {header}
        <nav className="pr-controls" aria-label={labels.keys}>
          <span className="pr-count" aria-hidden="true">
            {fill(labels.counter, { n: index + 1, total })}
          </span>
          <button type="button" className="pr-control" onClick={() => go(index - 1)} disabled={index === 0} aria-label={labels.previous} data-present-previous="">
            <span aria-hidden="true">‹</span>
          </button>
          <button type="button" className="pr-control" onClick={() => go(index + 1)} disabled={index === total - 1} aria-label={labels.next} data-present-next="">
            <span aria-hidden="true">›</span>
          </button>
          <button type="button" className="pr-control pr-wide" onClick={toggleFullscreen} data-present-fullscreen="">
            {labels.fullscreen}
          </button>
          <a className="pr-control pr-wide" href={backHref} data-present-exit="">
            {labels.exit}
          </a>
        </nav>
      </header>
      <main
        className="pr-stage"
        onPointerDown={(event) => {
          start.current = event.clientX;
        }}
        onPointerUp={(event) => {
          const from = start.current;
          start.current = null;
          if (from === null) return;
          const moved = event.clientX - from;
          if (Math.abs(moved) >= SWIPE) go(moved < 0 ? index + 1 : index - 1);
        }}
      >
        {slides.map((slide, i) => (
          <section key={i} className="pr-slide" hidden={i !== index} aria-roledescription="slide" aria-label={fill(labels.position, { n: i + 1, total })} data-present-slide={i + 1}>
            {slide}
          </section>
        ))}
      </main>
      <div className="pr-progress" aria-hidden="true">
        <span style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>
      <p className="pr-live" aria-live="polite">
        {fill(labels.position, { n: index + 1, total })}
      </p>
    </div>
  );
}
