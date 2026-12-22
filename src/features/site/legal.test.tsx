import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { PROJECT_REPO_URL, publicRepoUrl, sourceCodeUrl } from "./legal";
import { ProtectedEmail } from "./protected-email";

function withVariable(name: string, value: string | undefined, body: () => void) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    body();
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}

describe("source links and protected email", () => {
  it("links the source code with https and falls back to the public repository", () => {
    withVariable("SOURCE_CODE_URL", undefined, () => assert.equal(sourceCodeUrl(), PROJECT_REPO_URL));
    withVariable("SOURCE_CODE_URL", "javascript:alert(1)", () => assert.equal(sourceCodeUrl(), PROJECT_REPO_URL));
    withVariable("SOURCE_CODE_URL", " https://github.com/dono/repo ", () => assert.equal(sourceCodeUrl(), "https://github.com/dono/repo"));
    withVariable("PUBLIC_REPO_URL", "https://example.com/fork", () => withVariable("SOURCE_CODE_URL", undefined, () => assert.equal(sourceCodeUrl(), "https://example.com/fork")));
  });

  it("reads a public repository override only as an https address, else the project repository", () => {
    assert.equal(PROJECT_REPO_URL, "https://github.com/marcusbtc/openmapseo");
    withVariable("PUBLIC_REPO_URL", undefined, () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    withVariable("PUBLIC_REPO_URL", "", () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    withVariable("PUBLIC_REPO_URL", "http://example.com/repo", () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    withVariable("PUBLIC_REPO_URL", "https://example.com/a\"b", () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    withVariable("PUBLIC_REPO_URL", " https://example.com/owner/repo/ ", () => assert.equal(publicRepoUrl(), "https://example.com/owner/repo"));
  });

  it("writes the contact address inside email_off so the CDN leaves the server HTML alone", () => {
    const html = renderToStaticMarkup(<ProtectedEmail address="contact@example.com" />);
    assert.equal(html, '<span data-email=""><!--email_off--><a href="mailto:contact@example.com">contact@example.com</a><!--/email_off--></span>');
    assert.equal(renderToStaticMarkup(<ProtectedEmail address={'a"<b>@x.com'} />).includes("<b>"), false);
  });
});
