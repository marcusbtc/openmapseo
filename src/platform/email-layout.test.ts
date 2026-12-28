import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";

import { EMAIL_LOGO_PATH, appLayout, clientLayout, senderAddress } from "./email-layout";

const mail = { html: "<p>Your code</p>", text: "Your code\n\n012345", systemName: "Maps & <Co>", appUrl: "https://app.example.com" };

describe("email sender", () => {
  it("shows the name next to a bare address", () => {
    assert.equal(senderAddress("Open Map SEO", "no-reply@mail.example.com"), '"Open Map SEO" <no-reply@mail.example.com>');
  });

  it("keeps an address that already has a name", () => {
    assert.equal(senderAddress("Open Map SEO", "Acme <hi@example.com>"), "Acme <hi@example.com>");
  });

  it("does not let a name add another address or header", () => {
    assert.equal(senderAddress('Ana" <x@evil.example>\r\nBcc: y', "no-reply@example.com"), '"Ana x@evil.example Bcc: y" <no-reply@example.com>');
    assert.equal(senderAddress(' "" ', "no-reply@example.com"), "no-reply@example.com");
  });
});

describe("email layout", () => {
  it("puts the logo, the name and the address of the app around the message", () => {
    const html = appLayout(mail);
    assert.ok(html.includes(`src="https://app.example.com${EMAIL_LOGO_PATH}"`));
    assert.ok(html.includes("Maps &amp; &lt;Co&gt;"));
    assert.ok(html.includes('<a href="https://app.example.com"'));
    assert.ok(html.includes(mail.html));
    assert.ok(existsSync(`public${EMAIL_LOGO_PATH}`));
  });

  it("leaves out the logo and the link when the server has no address set", () => {
    assert.doesNotMatch(appLayout({ ...mail, appUrl: "" }), /<img|<a /);
  });

  it("keeps the app out of a report that an agency sends to its client", () => {
    const html = clientLayout("<p>Report</p>", "Pin & Agency");
    assert.match(html, /<p>Report<\/p>.*Pin &amp; Agency/);
    assert.match(html, /name="viewport"/);
    assert.doesNotMatch(html, /Open Map SEO|<img/);
  });
});
