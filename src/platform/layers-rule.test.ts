import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import { ESLint } from "eslint";

import { STILL_CROSSING } from "../../scripts/layers-rule.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const eslint = new ESLint({ cwd: root });

async function reported(file: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
  assert.deepEqual(result!.messages.filter((m) => m.fatal), []);
  return result!.messages.filter((m) => m.ruleId === "local/layers").length;
}

const POINTS_UP: Record<string, [string, string]> = {
  "a feature imported by the platform": ["src/platform/auth/example.ts", `import { save } from "@/features/insights/store"; export const a = save;`],
  "a type of a feature": ["src/platform/auth/example.ts", `import type { Save } from "@/features/insights/store"; export type A = Save;`],
  "a relative path into a feature": ["src/platform/auth/example.ts", `import { save } from "../../features/insights/store"; export const a = save;`],
  "a later import": ["src/platform/auth/example.ts", `export const a = () => import("@/features/insights/store");`],
  "an import inside a type": ["src/platform/auth/example.ts", `export type A = import("@/features/insights/store").Save;`],
  "a re-export": ["src/platform/auth/example.ts", `export { save } from "@/features/insights/store";`],
  "a re-export of everything": ["src/platform/auth/example.ts", `export * from "@/features/insights/store";`],
  "a component imported by the platform": ["src/platform/auth/example.ts", `import { Icon } from "@/ui/app/icons"; export const a = Icon;`],
  "a feature imported by the ui": ["src/ui/app/example.tsx", `import { save } from "@/features/insights/store"; export const a = save;`],
  "a route imported by the ui": ["src/ui/app/example.tsx", `import { GET } from "@/app/api/health/route"; export const a = GET;`],
  "a test of the platform that needs a feature": ["src/platform/auth/example.test.ts", `import { save } from "@/features/insights/store"; export const a = save;`],
};

const POINTS_DOWN: Record<string, [string, string]> = {
  "the platform using itself": ["src/platform/auth/example.ts", `import { db } from "@/platform/db/db"; import { a } from "../i18n/dates"; export const b = [db, a];`],
  "the ui using the platform": ["src/ui/app/example.tsx", `import { formatDate } from "@/platform/i18n/dates"; export const a = formatDate;`],
  "a feature using the ui, the platform and another feature": [
    "src/features/insights/example.ts",
    `import { Icon } from "@/ui/app/icons"; import { db } from "@/platform/db/db"; import { save } from "@/features/grid/store"; export const a = [Icon, db, save];`,
  ],
  "a route using a feature": ["src/app/app/example/page.tsx", `import { save } from "@/features/insights/store"; export const a = save;`],
  "a package": ["src/platform/auth/example.ts", `import { betterAuth } from "better-auth"; export const a = betterAuth;`],
};

describe("lint rule that keeps imports pointing down", () => {
  for (const [name, [file, code]] of Object.entries(POINTS_UP)) it(`reports ${name}`, async () => assert.equal(await reported(file, code), 1));
  for (const [name, [file, code]] of Object.entries(POINTS_DOWN)) it(`allows ${name}`, async () => assert.equal(await reported(file, code), 0));

  it("has no file left that is excused", () => assert.deepEqual(STILL_CROSSING, []));
});
