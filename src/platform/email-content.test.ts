import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { composeEmail, htmlToText } from "./email-content";

describe("email content", () => {
  it("writes the same blocks as HTML and as plain text", () => {
    const content = composeEmail("Confirm", ["Hi <Ana> & co.", { link: "https://app.example.com/verify-email/abc?x=1&y=2" }, "Bye"]);
    assert.equal(content.subject, "Confirm");
    assert.equal(
      content.html,
      '<p>Hi &lt;Ana&gt; &amp; co.</p><p><a href="https://app.example.com/verify-email/abc?x=1&amp;y=2">https://app.example.com/verify-email/abc?x=1&amp;y=2</a></p><p>Bye</p>',
    );
    assert.equal(content.text, "Hi <Ana> & co.\n\nhttps://app.example.com/verify-email/abc?x=1&y=2\n\nBye");
  });

  it("keeps the lines of a block apart in HTML", () => {
    const content = composeEmail("Receipt", ["Credits: 350\nPaid: $7.00"]);
    assert.equal(content.html, "<p>Credits: 350<br>Paid: $7.00</p>");
    assert.equal(content.text, "Credits: 350\nPaid: $7.00");
  });

  it("turns HTML written elsewhere into readable text and keeps the link", () => {
    const html = '<p>Hi &amp; welcome</p><p><a href="https://a.example/x">Open the report</a></p><p>Line one<br>line two</p><p><a href="https://a.example/y">https://a.example/y</a></p>';
    assert.equal(htmlToText(html), "Hi & welcome\n\nOpen the report (https://a.example/x)\n\nLine one\nline two\n\nhttps://a.example/y");
  });
});
