import { readFileSync } from "node:fs";
import path from "node:path";

import { zipStore } from "@/features/extension/zip";

export const SKILL_FOLDER = "openmapseo";
export const SKILL_ZIP_NAME = "openmapseo-agent-skill.zip";

const ORIGIN_MARK = /\{\{ORIGIN\}\}/g;

const FRONTMATTER = /^---\n[\s\S]*?\n---\n+/;
const RULES_HEADING = "## Rules\n";

function sourceText(file: string, origin: string, root: string = process.cwd()): string {
  return readFileSync(path.join(root, "src", "features", "integrations", "agent-skill", file), "utf8").replace(ORIGIN_MARK, origin);
}

export function skillText(origin: string, root?: string): string {
  return sourceText("SKILL.md", origin, root);
}

export function installText(origin: string, root?: string): string {
  const [connect, rules] = skillText(origin, root).replace(FRONTMATTER, "").split(RULES_HEADING);
  return `${connect}${sourceText("connect-clients.md", origin, root)}\n${RULES_HEADING}${rules}`;
}

export function skillZip(origin: string, root?: string): Buffer {
  return zipStore([{ name: `${SKILL_FOLDER}/SKILL.md`, data: Buffer.from(skillText(origin, root), "utf8") }]);
}

export function toolNamesIn(markdown: string): string[] {
  const names = new Set<string>();
  for (const match of markdown.matchAll(/`([a-z]+(?:_[a-z0-9]+)+)`/g)) names.add(match[1]!);
  return [...names].sort();
}
