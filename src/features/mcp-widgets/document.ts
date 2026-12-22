import { readFileSync } from "node:fs";
import path from "node:path";

import { LATTICE_SIDE } from "@/features/grid/lattice";
import { DEFAULT_SIZE, DEFAULT_SPACING, spacingKm } from "@/features/grid/model";

import { widgetTexts } from "./texts";
import type { Widget } from "./widgets";

export function viewSource(file: string): string {
  return readFileSync(path.join(process.cwd(), "src", "features", "mcp-widgets", "view", file), "utf8");
}

const SCALE_TOKEN = /--(?:space|text|radius)-[\w-]+:[^;]+;/g;

function scaleTokens(): string {
  const tokens = readFileSync(path.join(process.cwd(), "src", "ui", "styles", "tokens.css"), "utf8").match(SCALE_TOKEN);
  if (!tokens) throw new Error("tokens.css has no size tokens");
  return `:root { ${tokens.join(" ")} }`;
}

const inlineJson = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

export function widgetHtml(widget: Widget): string {
  const config = { name: widget.name, texts: widgetTexts(widget), grid: { size: DEFAULT_SIZE, spacingKm: spacingKm(DEFAULT_SPACING), largestSide: LATTICE_SIDE } };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${widget.title}</title>
<style>
${scaleTokens()}
${viewSource("card.css")}
</style>
</head>
<body>
<main id="card" aria-busy="true"></main>
<script type="application/json" id="config">${inlineJson(config)}</script>
<script>
${viewSource("host.js")}
</script>
<script>
${viewSource(`${widget.name}.js`)}
</script>
</body>
</html>
`;
}
