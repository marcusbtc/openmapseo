import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { ESLint } from "eslint";

import { MAY_USE_THE_MAIN_BUSINESS } from "../../../scripts/main-business-rule.mjs";

const root = path.resolve(import.meta.dirname, "../../..");
const eslint = new ESLint({ cwd: root });

async function reported(code: string, file = "src/features/insights/store.ts"): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
  assert.deepEqual(result!.messages.filter((m) => m.fatal), []);
  return result!.messages.filter((m) => m.ruleId === "local/main-business").length;
}

const LOOKUPS: Record<string, string> = {
  "first by the flag": `export const a = (accountId) => db.googleProfile.findFirst({ where: { accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }] });`,
  "first by the flag alone": `export const a = (accountId) => tx.googleProfile.findFirstOrThrow({ where: { accountId }, orderBy: { favorite: "desc" } });`,
  "first by the shared order": `export const a = (accountId) => db.googleProfile.findFirst({ where: { accountId }, orderBy: MAIN_FIRST });`,
  "first with an optional business": `export const a = (accountId, id) => db.googleProfile.findFirst({ where: { accountId, ...(id ? { id } : {}) }, orderBy: MAIN_FIRST });`,
  "any active business": `export const a = (accountId) => db.googleProfile.findFirst({ where: { accountId, active: true }, select: { id: true } });`,
  "a list of one": `export const a = (accountId) => db.googleProfile.findMany({ where: { accountId }, orderBy: MAIN_FIRST, take: 1 });`,
  "the first of a list": `export async function a(accountId) { const [main] = await db.googleProfile.findMany({ where: { accountId }, orderBy: MAIN_FIRST }); return main; }`,
  "the first of a list by index": `export const a = async (accountId) => (await db.googleProfile.findMany({ where: { accountId }, orderBy: [{ favorite: "desc" }] }))[0];`,
  "the marked one": `export const a = (accountId) => db.googleProfile.findMany({ where: { accountId, favorite: true } });`,
  "the marked one of a list": `export const a = (rows) => rows.find((row) => row.favorite);`,
  "the marked one of a menu": `export const a = (rows) => rows.find(({ primary }) => primary);`,
  "the shared lookup": `import { mainBusinessId } from "@/features/businesses/main-id"; export const a = mainBusinessId;`,
  "the shared lookup by a relative path": `import { mainBusinessId as main } from "./main-id"; export const a = main;`,
  "the main business of a person": `import { mainBusinessFor } from "@/features/businesses/scoped-business"; export const a = mainBusinessFor;`,
  "the lookup of the API": `import { profileOrMain } from "@/features/account-api/shared"; export const a = profileOrMain;`,
};

const FINE: Record<string, string> = {
  "one business by id": `export const a = (accountId, id) => db.googleProfile.findFirst({ where: { accountId, id, active: true } });`,
  "one business by its Google location": `export const a = (accountId, googleLocation) => db.googleProfile.findFirst({ where: { accountId, googleLocation } });`,
  "every business with the main one first": `export const a = (accountId) => db.googleProfile.findMany({ where: { accountId }, orderBy: MAIN_FIRST });`,
  "the question if there is one": `import { hasBusiness } from "@/features/businesses/main-id"; export const a = hasBusiness;`,
  "the first of another table": `export const a = (accountId) => db.siteAudit.findFirst({ where: { accountId }, orderBy: { createdAt: "desc" } });`,
};

describe("the lint rule about the main business", () => {
  for (const [name, code] of Object.entries(LOOKUPS)) {
    it(`reports ${name}`, async () => assert.ok((await reported(code)) > 0));
  }

  for (const [name, code] of Object.entries(FINE)) {
    it(`accepts ${name}`, async () => assert.equal(await reported(code), 0));
  }

  it("covers pages and components, and lets only the listed files look", async () => {
    const code = LOOKUPS["first by the flag"]!;
    assert.ok((await reported(code, "src/app/app/insights/page.tsx")) > 0);
    assert.equal(await reported(code, "src/features/businesses/main-id.ts"), 0);
    assert.equal(await reported(code, "src/features/insights/store.test.ts"), 0);
  });

  it("lists only files that exist, each with its reason", () => {
    const files = readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" }).map((file) => `src/${file}`);
    for (const [file, reason] of Object.entries(MAY_USE_THE_MAIN_BUSINESS)) {
      const folder = file.replace(/\/\*\*$/, "");
      assert.ok(folder === file ? existsSync(path.join(root, file)) : files.some((f) => f.startsWith(`${folder}/`)), file);
      assert.ok(reason.length > 20, file);
    }
  });
});
