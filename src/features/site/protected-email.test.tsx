import assert from "node:assert/strict";
import { it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { protectedAddress, ProtectedEmailText } from "@/features/site/protected-email";

it("writes the signed-in email inside email_off, without a mailto link, so the CDN does not rewrite it", () => {
  const html = renderToStaticMarkup(<ProtectedEmailText className="cx-account-email" address="owner@example.com" />);
  assert.equal(html, '<span class="cx-account-email"><!--email_off-->owner@example.com<!--/email_off--></span>');
  assert.equal(renderToStaticMarkup(<ProtectedEmailText className="x" address={'a"<b>@x.com'} />).includes("<b>"), false);
});

it("wraps every email an app message shows in an address tag, so the screen can keep it out of the CDN rewrite", () => {
  const texts = (node: unknown, key: string): Array<[string, string]> =>
    typeof node === "string" ? [[key, node]] : node && typeof node === "object" ? Object.entries(node).flatMap(([k, v]) => texts(v, `${key}.${k}`)) : [];
  for (const catalog of [en, pt, es]) {
    for (const [key, text] of texts(catalog.app, "app")) {
      if (key.endsWith("Placeholder")) continue;
      const outside = text.replace(/<address>[^<]*<\/address>/g, "");
      assert.doesNotMatch(outside, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, key);
      if (key.startsWith("app.reportBug.")) assert.doesNotMatch(outside, /\{email\}/, key);
    }
  }
});

it("renders a tagged address from a rich message inside email_off", () => {
  assert.equal(renderToStaticMarkup(protectedAddress(["onboarding@", "resend.dev"])), "<span><!--email_off-->onboarding@resend.dev<!--/email_off--></span>");
});
