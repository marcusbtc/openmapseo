import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { buildMessages, LOCALES } from "../../../scripts/messages.mjs";

const MAX_LINES = 400;
const folder = path.join(process.cwd(), "messages");
const names = (locale: string) => readdirSync(path.join(folder, locale)).sort();

function keys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keys(child, `${prefix}.${key}`));
}

function withFiles(files: Record<string, unknown>, run: (root: string) => void) {
  const root = mkdtempSync(path.join(tmpdir(), "messages-"));
  try {
    for (const locale of [...LOCALES, "local"]) mkdirSync(path.join(root, "messages", locale), { recursive: true });
    for (const [file, value] of Object.entries(files)) writeFileSync(path.join(root, "messages", file), JSON.stringify(value));
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const built = (root: string, locale: string) => JSON.parse(readFileSync(path.join(root, "messages", `${locale}.json`), "utf8")) as unknown;

describe("message files", () => {
  it("every language has the same files with the same keys", () => {
    for (const locale of LOCALES) {
      assert.deepEqual(names(locale), names("en"), locale);
      for (const name of names("en")) {
        const of = (language: string) => keys(JSON.parse(readFileSync(path.join(folder, language, name), "utf8"))).sort();
        assert.deepEqual(of(locale), of("en"), `messages/${locale}/${name}`);
      }
    }
  });

  it(`no file has more than ${MAX_LINES} lines`, () => {
    const long = LOCALES.flatMap((locale) => names(locale).map((name) => path.join(folder, locale, name))).filter((file) => readFileSync(file, "utf8").trimEnd().split("\n").length > MAX_LINES);
    assert.deepEqual(long, []);
  });

  it("joins the files of a language", () => {
    withFiles({ "en/a.json": { app: { a: "1" } }, "en/b.json": { app: { b: "2" }, nav: "3" } }, (root) => {
      buildMessages(root);
      assert.deepEqual(built(root, "en"), { app: { a: "1", b: "2" }, nav: "3" });
      assert.deepEqual(built(root, "es"), {});
    });
  });

  it("stops when two files have the same text", () => {
    withFiles({ "es/a.json": { app: { a: "1" } }, "es/b.json": { app: { a: "2" } } }, (root) => {
      assert.throws(() => buildMessages(root), /messages\/es\/b\.json repeats the text "app\.a"/);
    });
  });

  it("the texts of an install replace and complete the texts of the app", () => {
    withFiles({ "en/a.json": { app: { a: "1", b: "2" } }, "local/en.json": { app: { a: "mine" }, more: "3" } }, (root) => {
      buildMessages(root);
      assert.deepEqual(built(root, "en"), { app: { a: "mine", b: "2" }, more: "3" });
    });
  });
});
