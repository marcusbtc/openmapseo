import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("home heading date", () => {
  it("capitalizes the weekday in the text, so every width shows the same heading", () => {
    const page = read("../../app/app/page.tsx");
    assert.match(page, /const today = capitalizeFirst\(dateFormatter\(locale, \{ weekday: "long"/);
    assert.doesNotMatch(read("./home.css"), /h1::first-letter/);
  });
});
