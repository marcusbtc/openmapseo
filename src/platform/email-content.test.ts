import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { composeEmail, htmlToText } from "./email-content";

describe("email content", () => {
  it("writes the same blocks as HTML and as plain text", () => {
    const content = composeEmail("Confirm <now>", ["Hi <Ana> & co.", { link: "https://app.example.com/verify-email/abc?x=1&y=2", label: "Open & confirm" }, "Bye"]);
    assert.equal(content.subject, "Confirm <now>");
    assert.match(content.html, /<h1[^>]*>Confirm &lt;now&gt;<\/h1>/);
    assert.match(content.html, /<p[^>]*>Hi &lt;Ana&gt; &amp; co\.<\/p>/);
    assert.match(content.html, /<a href="https:\/\/app\.example\.com\/verify-email\/abc\?x=1&amp;y=2"[^>]*>Open &amp; confirm<\/a>/);
    assert.equal(content.text, "Hi <Ana> & co.\n\nOpen & confirm: https://app.example.com/verify-email/abc?x=1&y=2\n\nBye");
  });

  it("puts a code on a line of its own, so it can be read and copied", () => {
    const content = composeEmail("Code", ["Your code:", { code: "012345" }, "It works once."]);
    assert.match(content.html, /<p style="[^"]+">012345<\/p>/);
    assert.equal(content.text, "Your code:\n\n012345\n\nIt works once.");
  });

  it("keeps the lines of a block apart in HTML", () => {
    const content = composeEmail("Receipt", [{ lines: ["Credits: 350", "Paid: $7.00"] }]);
    assert.match(content.html, /<p[^>]*>Credits: 350<br>Paid: \$7\.00<\/p>/);
    assert.equal(content.text, "Credits: 350\nPaid: $7.00");
  });

  it("turns HTML written elsewhere into readable text and keeps the link", () => {
    const html = '<p>Hi &amp; welcome</p><p><a href="https://a.example/x">Open the report</a></p><p>Line one<br>line two</p><p><a href="https://a.example/y">https://a.example/y</a></p>';
    assert.equal(htmlToText(html), "Hi & welcome\n\nOpen the report (https://a.example/x)\n\nLine one\nline two\n\nhttps://a.example/y");
  });
});
