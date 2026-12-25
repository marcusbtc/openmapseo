import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";

import messages from "../../../messages/en.json";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const TRANSLATOR = /\bconst (\w+) = (?:await )?(?:useTranslations|getTranslations|serverTranslation|englishTranslator)\((?:"([\w.]+)")?\)/g;

function hasText(address: string): boolean {
  let node: unknown = messages;
  for (const part of address.split(".")) node = node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined;
  return typeof node === "string";
}

function arrivesFromElsewhere(source: string, name: string): boolean {
  return new RegExp(`[[,({]\\s*${name}\\s*[,\\])}:]`).test(source);
}

function missingTexts(source: string): string[] {
  const homes = new Map<string, string[]>();
  for (const [, name, home] of source.matchAll(TRANSLATOR)) homes.set(name!, [...(homes.get(name!) ?? []), home ? `${home}.` : ""]);
  return [...homes].filter(([name]) => !arrivesFromElsewhere(source, name)).flatMap(([name, options]) =>
    [...source.matchAll(new RegExp(`(?<![\\w.])${name}(?:\\.rich)?\\("([\\w.]+)"`, "g"))].map((match) => match[1]!).filter((key) => !options.some((home) => hasText(`${home}${key}`))).map((key) => `${options[0]}${key}`),
  );
}

it("every text that the code asks for by its name exists", () => {
  const files = globSync("src/**/*.{ts,tsx}", { cwd: ROOT }).filter((file) => !/\.test\.tsx?$/.test(file));
  const missing = files.flatMap((file) => missingTexts(readFileSync(path.join(ROOT, file), "utf8")).map((address) => `${file}: ${address}`));
  assert.deepEqual(missing, []);
});
