"use client";

import { useEffect, useRef } from "react";

const POINTER_THAT_HOVERS = "(hover: hover) and (pointer: fine)";

export function DotField() {
  const field = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = field.current;
    if (!element || !window.matchMedia(POINTER_THAT_HOVERS).matches) return;
    const root = document.documentElement;
    let frame = 0;

    function follow(event: PointerEvent) {
      const { clientX, clientY } = event;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!element) return;
        const box = element.getBoundingClientRect();
        element.style.setProperty("--ac-x", `${clientX - box.left}px`);
        element.style.setProperty("--ac-y", `${clientY - box.top}px`);
        element.dataset.lit = "true";
      });
    }

    function leave() {
      cancelAnimationFrame(frame);
      delete element?.dataset.lit;
    }

    window.addEventListener("pointermove", follow, { passive: true });
    root.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", follow);
      root.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <div ref={field} className="ac-field" aria-hidden="true" />;
}
