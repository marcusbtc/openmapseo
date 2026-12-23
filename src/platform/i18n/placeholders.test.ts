import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";

const root = path.resolve(import.meta.dirname, "../../..");
const PASSED_THROUGH = /(\w+): "\{(\w+)\}"/g;

it("a page that leaves a placeholder for the browser to fill keeps its message name", () => {
  const pages = globSync("src/app/**/page.tsx", { cwd: root });
  const renamed = pages.flatMap((page) =>
    [...readFileSync(path.join(root, page), "utf8").matchAll(PASSED_THROUGH)].filter(([, name, marker]) => name !== marker).map(([text]) => `${page}: ${text}`),
  );
  assert.ok(pages.length > 0);
  assert.deepEqual(renamed, []);
});
