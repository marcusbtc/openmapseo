import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { SCREENS } from "@/demo/components/screens";

import { SETUP_STEPS } from "@/features/onboarding/steps";

import { siteServes } from "./site-server";

function repoRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, "package.json"))) {
    const above = dirname(dir);
    if (above === dir) throw new Error("package.json não encontrado");
    dir = above;
  }
  return dir;
}

const ROOT = repoRoot();

const SOURCES = [
  "src/app/(site)/demo/page.tsx",
  "src/demo/components/screens.tsx",
  "src/demo/components/nav.tsx",
  "src/demo/components/footer.tsx",
  "src/app/setup/page.tsx",
  "src/app/setup/[step]/page.tsx",
  "src/features/access/actions.ts",
  "src/ui/app/sidebar.tsx",
  "src/ui/app/account-menu.tsx",
];

const LISTS: Record<string, readonly string[]> = {
  tela: SCREENS,
  step: SETUP_STEPS.map((step) => step.id),
};

type Route = { chunks: string[]; estaticos: number };

function pages(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) pages(path, acc);
    else if (name === "page.tsx") acc.push(path);
  }
  return acc;
}

function routeOf(file: string): Route {
  const rel = file.slice(ROOT.length).replace(/^\//, "").replace(/^src\/app\//, "").replace(/\/page\.tsx$/, "");
  const chunks = rel.split("/").filter((part) => !(part.startsWith("(") && part.endsWith(")")));
  return {
    chunks,
    estaticos: chunks.filter((part) => !part.startsWith("[")).length,
  };
}

const ROUTES = pages(join(ROOT, "src/app")).map(routeOf);

function house(route: Route, chunks: string[]): boolean {
  let i = 0;
  let j = 0;
  while (i < route.chunks.length) {
    const part = route.chunks[i];
    if (part.startsWith("[[...") && part.endsWith("]]")) return true;
    if (part.startsWith("[...") && part.endsWith("]")) return j <= chunks.length;
    if (j >= chunks.length) return false;
    if (part.startsWith("[") && part.endsWith("]")) {
      const name = part.slice(1, -1);
      const list = LISTS[name];
      if (list && !list.includes(chunks[j])) return false;
      i += 1;
      j += 1;
      continue;
    }
    if (part !== chunks[j]) return false;
    i += 1;
    j += 1;
  }
  return j === chunks.length;
}

function exists(path: string): boolean {
  if (siteServes(path)) return true;
  const chunks = path.split("/").filter(Boolean);
  const findings = ROUTES.filter((route) => house(route, chunks));
  if (findings.length === 0) return false;
  const best = Math.max(...findings.map((route) => route.estaticos));
  return findings.some((route) => route.estaticos === best);
}

function fileLinks(file: string): string[] {
  const text = readFileSync(join(ROOT, file), "utf8");
  const findings = text.match(/(?:href[=:]|redirect\()\s*["'`](\/[^"'`?#]*)/g) ?? [];
  return findings.map((item) => item.replace(/^.*["'`](\/[^"'`]*)/, "$1"));
}

describe("internal links", () => {
  it("every link in /demo, /setup and the /app nav opens a page", () => {
    const links = new Set<string>([
      ...SOURCES.flatMap(fileLinks),
      ...SCREENS.map((screen) => `/demo/${screen}`),
      ...SETUP_STEPS.map((step) => `/setup/${step.id}`),
    ]);
    assert.ok(links.size >= 30, `só achei ${links.size} links`);
    const broken: string[] = [];
    for (const link of links) {
      if (!link.startsWith("/") || link.startsWith("//") || link.includes("${")) continue;
      const destination = link.split("?")[0]?.split("#")[0] ?? link;
      if (!exists(destination)) broken.push(`${link} → ${destination}`);
    }
    assert.deepEqual(broken, []);
  });
});
