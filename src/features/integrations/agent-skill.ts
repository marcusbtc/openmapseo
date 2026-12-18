import { readFileSync } from "node:fs";
import path from "node:path";

import { zipStore } from "@/features/extension/zip";

export const SKILL_FOLDER = "openmapseo";
export const SKILL_ZIP_NAME = "openmapseo-agent-skill.zip";

const ORIGIN_MARK = /\{\{ORIGIN\}\}/g;

export function skillSourcePath(root: string = process.cwd()): string {
  return path.join(root, "src", "features", "integrations", "agent-skill", "SKILL.md");
}

export function skillText(origin: string, root?: string): string {
  return readFileSync(skillSourcePath(root), "utf8").replace(ORIGIN_MARK, origin);
}

export function skillZip(origin: string, root?: string): Buffer {
  return zipStore([{ name: `${SKILL_FOLDER}/SKILL.md`, data: Buffer.from(skillText(origin, root), "utf8") }]);
}

export function toolNamesIn(markdown: string): string[] {
  const names = new Set<string>();
  for (const match of markdown.matchAll(/`([a-z]+(?:_[a-z0-9]+)+)`/g)) names.add(match[1]!);
  return [...names].sort();
}
