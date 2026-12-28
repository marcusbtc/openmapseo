import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const sources = (folder: string, ending: RegExp) => readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" }).filter((file) => ending.test(file) && !/\.test\./.test(file)).map((file) => `${folder}/${file}`);

describe("the app with a keyboard", () => {
  it("offers a way past the menu before anything else", () => {
    const layout = read("src/app/app/layout.tsx");
    const skip = layout.indexOf('href="#content"');
    assert.ok(skip > 0 && skip < layout.indexOf("<Sidebar"), "the link to the content comes before the menu");
    assert.match(layout, /className="cx-content" id="content" tabIndex=\{-1\}/);
  });

  it("scrolls what has the focus out from under the bars", () => {
    const css = read("src/ui/styles/app.css");
    assert.match(css, /html:has\(\.cx\) \{ scroll-padding: /);
    assert.match(css, /html:has\(\.cx-tabs\) \{ scroll-padding-bottom: /);
    const own = sources("src/features", /\.css$/).filter((file) => read(file).includes("scroll-margin-top"));
    assert.deepEqual(own, [], "the page already leaves room for the top bar");
  });

  it("names the search button by the words on it", () => {
    const button = /<button[^>]*className="cx-topbar-search"[\s\S]*?<\/button>/.exec(read("src/features/shell/topbar.tsx"))?.[0] ?? "";
    assert.match(button, /cx-topbar-search-label/);
    assert.doesNotMatch(button, /aria-label/);
  });

  it("goes back to where the person was when Quick jump closes", () => {
    assert.match(read("src/features/shell/command-palette.tsx"), /const before = document\.activeElement;[\s\S]+before\.focus\(/);
  });
});
