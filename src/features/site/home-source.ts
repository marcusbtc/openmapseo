import { readFileSync } from "node:fs";

const HOME_FILES = ["landing.tsx", "home-panel.tsx", "home-figures.tsx", "home-open-source.tsx"];

export function readHomeSource(): string {
  return HOME_FILES.map((file) => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
}
