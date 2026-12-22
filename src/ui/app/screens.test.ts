import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";

const ROOT = "src/app/app";

function screens(): string[] {
  return readdirSync(ROOT, { recursive: true, encoding: "utf8" })
    .filter((file) => file === "page.tsx" || file.endsWith("/page.tsx"))
    .map((file) => `/app/${file}`.replace(/\/page\.tsx$/, ""))
    .sort();
}

it("docs/app-screens.md defines every signed-in screen once", () => {
  const rows = [...readFileSync("docs/app-screens.md", "utf8").matchAll(/^\| `(\/app[^`]*)` \|/gm)].map((match) => match[1]);
  assert.deepEqual(rows.sort(), screens());
});
