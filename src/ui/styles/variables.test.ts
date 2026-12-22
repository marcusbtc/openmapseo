import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const definition = /(--[\w-]+)\s*:|"(--[\w-]+)"/g;
const useWithoutFallback = /var\((--[\w-]+)\s*\)/g;

const sources = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
  .filter((file) => /\.(css|tsx?)$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => join(root, "src", file));

it("every variable the shared styles use has a value somewhere, so a colour never falls back to transparent", () => {
  const texts = new Map(sources.map((file) => [file, readFileSync(file, "utf8")]));
  const defined = new Set([...texts.values()].flatMap((text) => [...text.matchAll(definition)].map(([, inCss, inScript]) => inCss ?? inScript)));
  const missing = [...texts]
    .filter(([file]) => file.startsWith(join(root, "src/ui/")) && file.endsWith(".css"))
    .flatMap(([file, text]) => [...text.matchAll(useWithoutFallback)].filter(([, name]) => !defined.has(name)).map(([, name]) => `${relative(root, file)} uses ${name}`));
  assert.deepEqual(missing, []);
});
