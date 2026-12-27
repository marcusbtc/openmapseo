import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { parseClosedSections, toggleClosedSection } from "./closed-sections";
import { NavSection, type NavGroup } from "./nav-section";

const css = readFileSync(new URL("./nav-section.css", import.meta.url), "utf8");
const content: NavGroup = {
  id: "groupContent",
  label: "Content",
  items: [
    { href: "/app/posts", label: "Posts", icon: "calendarGrid" },
    { href: "/app/posts/analyze", label: "Posts analysis", icon: "calendar" },
  ],
};
const render = (group: NavGroup) => renderToStaticMarkup(<NavSection group={group} current="/app/posts" openHref={(href) => href} iconsOnly={false} />);

describe("menu sections that open and close", () => {
  it("starts open, with a button that controls the list of the section", () => {
    const html = render(content);
    const controlled = /<button type="button" class="cx-nav-label" aria-expanded="true" aria-controls="([^"]+)"/.exec(html)?.[1];
    assert.ok(controlled);
    assert.ok(html.includes(`<ul id="${controlled}"`));
    assert.doesNotMatch(html, /data-closed/);
  });

  it("has no button over the items that belong to no section", () => {
    assert.doesNotMatch(render({ ...content, label: null }), /<button/);
  });

  it("closes and opens one section without touching the others", () => {
    const closed = toggleClosedSection(["groupAI"], "groupContent");
    assert.deepEqual(closed, ["groupAI", "groupContent"]);
    assert.deepEqual(toggleClosedSection(closed, "groupAI"), ["groupContent"]);
  });

  it("opens every section when the saved value is broken", () => {
    for (const saved of ["", "{", "null", "3", '{"a":1}']) assert.deepEqual(parseClosedSections(saved), []);
    assert.deepEqual(parseClosedSections('["groupAI",1]'), ["groupAI"]);
  });

  it("saves each section of the menu under its text key, the same in every language", () => {
    const menu = readFileSync(new URL("./sidebar.tsx", import.meta.url), "utf8");
    const sections = [...menu.matchAll(/id: "(\w+)",\s*label: t\("(\w+)"\)/g)];
    assert.equal(sections.length, menu.split('label: t("group').length - 1);
    for (const [, id, key] of sections) assert.equal(id, key);
    assert.equal(new Set(sections.map(([, id]) => id)).size, sections.length);
  });

  it("keeps the current screen in view in a closed section, and every icon in the narrow menu", () => {
    const hiding = css.split("\n").filter((line) => line.includes("[data-closed]"));
    assert.equal(hiding.length, 2);
    for (const line of hiding) assert.match(line, /li:not\(:has\(\[aria-current="page"\]\)\) \{ display: none; \}/);
    assert.match(css, /@media \(min-width: 900px\) \{\s*\.cx-side:not\(\[data-collapsed\]\) \.cx-nav-group\[data-closed\]/);
  });
});
