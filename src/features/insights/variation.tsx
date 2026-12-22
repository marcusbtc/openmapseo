import { variation } from "@/platform/google-business/performance-api";

import type { InsightsT } from "./insights-view";

const pctText = (v: number, language: string) => `${Math.abs(v).toLocaleString(language, { maximumFractionDigits: 1 })}%`;

export function Variation({ atual, anterior, t, idioma, shape }: { atual: number; anterior: number; t: InsightsT; idioma: string; shape: "chip" | "texto" | "acento" }) {
  const v = variation(atual, anterior);
  if (v === null) return null;
  const text = v === 0 ? t("noChange") : `${v > 0 ? "+" : "−"}${pctText(v, idioma)}`;
  const aria = v === 0 ? t("same") : t(v > 0 ? "up" : "down", { v: pctText(v, idioma) });
  const className =
    shape === "chip"
      ? "oml-chip ins-var ins-var--chip"
      : shape === "acento"
        ? "oml-chip oml-chip-m ins-var"
        : `ins-var${v === 0 ? "" : v > 0 ? " oml-ok" : " oml-bad"}`;
  return (
    <span className={className} data-tone={shape !== "texto" && v !== 0 ? (v > 0 ? "ok" : "bad") : undefined} aria-label={aria}>
      {text}
    </span>
  );
}
