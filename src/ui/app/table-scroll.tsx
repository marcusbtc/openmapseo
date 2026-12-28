"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type Name = { label: string; labelledBy?: undefined } | { label?: undefined; labelledBy: string };

export function TableScroll({ label, labelledBy, children }: Name & { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const watch = new ResizeObserver(() => setScrolls(element.scrollWidth > element.clientWidth));
    watch.observe(element);
    for (const child of element.children) watch.observe(child);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="oml-t-scroll" role="group" aria-label={label} aria-labelledby={labelledBy} tabIndex={scrolls ? 0 : undefined}>
      {children}
    </div>
  );
}
