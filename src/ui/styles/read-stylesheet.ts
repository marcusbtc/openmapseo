import { readFileSync } from "node:fs";

const IMPORT_LINE = /^@import "(\.[^"]+)";$/gm;

export function readStylesheet(url: URL): string {
  return readFileSync(url, "utf8").replace(IMPORT_LINE, (_line, file: string) => readStylesheet(new URL(file, url)));
}
