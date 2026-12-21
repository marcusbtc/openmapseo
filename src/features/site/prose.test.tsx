import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";

import { docText, legalText, postText } from "./articles";
import { renderProse } from "./prose";
import { DOCS, POSTS } from "./slugs";

const LABELS = { copy: "Copy", copied: "Copied" };

function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function codeBodies(html: string): string[] {
  return [...html.matchAll(/<div class="code-body">([\s\S]*?)<\/div>/g)].map((match) => textOf(match[1]));
}

describe("prose", () => {
  it("gives each section heading a unique id, an anchor link and a place in the outline", () => {
    const { html, headings } = renderProse("## Before you start\n\nText.\n\n### Zapier\n\n## Antes de começar\n\n### Zapier", LABELS);
    assert.deepEqual(headings, [
      { level: 2, id: "before-you-start", text: "Before you start" },
      { level: 3, id: "zapier", text: "Zapier" },
      { level: 2, id: "antes-de-comecar", text: "Antes de começar" },
      { level: 3, id: "zapier-2", text: "Zapier" },
    ]);
    assert.match(html, /<h2 id="before-you-start" class="prose-heading"><a href="#before-you-start">Before you start<\/a><\/h2>/);
    assert.match(html, /<h3 id="zapier-2" class="prose-heading"><a href="#zapier-2">Zapier<\/a><\/h3>/);
  });

  it("highlights fenced code with the site palette, names the language and keeps the exact text for the copy button", () => {
    const source = 'const answer = { valid: true };\nconsole.log("ok");';
    const { html, code } = renderProse(`Intro with \`inline\` code.\n\n\`\`\`js\n${source}\n\`\`\``, LABELS);
    assert.equal(code, true);
    assert.match(html, /<code>inline<\/code>/);
    assert.match(html, /<span class="code-language">JavaScript<\/span>/);
    assert.match(html, /<button type="button" class="code-copy" data-copied="Copied" hidden=""><svg[^>]*aria-hidden="true"[\s\S]*?<span>Copy<\/span><\/button>/);
    assert.match(html, /style="color:var\(--code-token-keyword\)"/);
    assert.match(html, /<span class="code-line">/);
    assert.doesNotMatch(html, /class="line"/);
    assert.doesNotMatch(html, /#[0-9a-f]{6}/i);
    assert.deepEqual(codeBodies(html), [source]);
  });

  it("reports no code when a page has none, so the page can skip the copy script", () => {
    assert.equal(renderProse("Just a paragraph.", LABELS).code, false);
  });

  it("keeps a contact address inside email_off", () => {
    const { html } = renderProse("Write to [a@example.com](mailto:a@example.com).", LABELS);
    assert.match(html, /<span data-email=""><!--email_off--><a href="mailto:a@example.com">a@example.com<\/a><!--\/email_off--><\/span>/);
  });

  it("renders every doc, post and legal page with one highlighted block per fence and the code text intact", () => {
    for (const locale of LOCALES) {
      const pages = [...DOCS.map((slug) => docText(slug, locale).body), ...POSTS.map((slug) => postText(slug, locale).body), legalText("privacy", locale).body, legalText("terms", locale).body];
      for (const markdown of pages) {
        const fences = [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)\n```$/gm)].map((match) => match[1]);
        assert.deepEqual(codeBodies(renderProse(markdown, LABELS).html), fences, locale);
      }
    }
  });
});
