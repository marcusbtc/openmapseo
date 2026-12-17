"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";

function rounded(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale;
}

export function NumberValue({ valor, decimals = 0 }: { valor: number; decimals?: number }) {
  const locale = useLocale();
  const [current, setCurrent] = useState(valor);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      const frame = requestAnimationFrame(() => setCurrent(valor));
      return () => cancelAnimationFrame(frame);
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / 280);
      setCurrent(rounded(valor * progress, decimals));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [valor, decimals]);

  return <span className="number">{current.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
}
