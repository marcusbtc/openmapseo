import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { formPreferences } from "./preferences";
import { EmailChannel, type EmailChannelTexts } from "./email-channel";

function texts(catalog: typeof en): EmailChannelTexts {
  const t = catalog.app.alerts;
  return { channel: t.channel.email, emailTo: t.emailTo, emailToHint: t.emailToHint, emailOff: t.emailOff };
}

function render(ready: boolean, catalog: typeof en = en, enabled = true) {
  return renderToStaticMarkup(<EmailChannel ready={ready} enabled={enabled} to="a@example.com, b@example.com" placeholder="owner@example.com" texts={texts(catalog)} />);
}

function form(html: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const match of html.matchAll(/<input(?=[^>]*\bname="([^"]+)")(?![^>]*\bdisabled)[^>]*>/g)) {
    const tag = match[0];
    const value = /value="([^"]*)"/.exec(tag)?.[1] ?? "";
    const checkbox = /type="checkbox"/.test(tag);
    if (checkbox && !/checked/.test(tag)) continue;
    fields.set(match[1], checkbox ? "on" : value);
  }
  return fields;
}

describe("alert email channel", () => {
  it("shows email as not set up, with the box disabled, while no provider is configured", () => {
    for (const catalog of [en, pt, es]) {
      const html = render(false, catalog);
      assert.ok(html.includes(catalog.app.alerts.emailOff));
      assert.match(html, /<input type="checkbox" disabled=""[^>]*>/);
      assert.doesNotMatch(html, /<input type="checkbox" name="emailEnabled"/);
      assert.doesNotMatch(html, /type="text"/);
      assert.match(html, /data-ready="false"/);
    }
  });

  it("keeps the saved email choice when the form is saved without a provider", () => {
    const kept = formPreferences(form(render(false, en, true)));
    assert.equal(kept.email.enabled, true);
    assert.deepEqual(kept.email.to, ["a@example.com", "b@example.com"]);
    assert.equal(formPreferences(form(render(false, en, false))).email.enabled, false);
  });

  it("offers the email box and the address field once a provider is configured", () => {
    for (const catalog of [en, pt, es]) {
      const html = render(true, catalog);
      assert.ok(!html.includes(catalog.app.alerts.emailOff));
      assert.match(html, /<input type="checkbox" name="emailEnabled" checked=""/);
      assert.match(html, /<input class="oml-in" type="text"[^>]*name="emailTo" value="a@example.com, b@example.com"/);
      assert.match(html, /data-ready="true"/);
    }
  });

  it("the alerts screen reads the email check and swaps the lede", () => {
    const page = readFileSync(new URL("../../app/app/alerts/page.tsx", import.meta.url), "utf8");
    assert.match(page, /emailReady\(\)/);
    assert.match(page, /emailOn \? t\("lede"\) : t\("ledeNoEmail"\)/);
    assert.match(page, /<PreferencesForm [^>]*emailOn=\{emailOn\}/);
    const preferencesForm = readFileSync(new URL("./preferences-form.tsx", import.meta.url), "utf8");
    assert.match(preferencesForm, /<EmailChannel\s+ready=\{emailOn\}/);
    for (const catalog of [en, pt, es]) {
      assert.doesNotMatch(catalog.app.alerts.ledeNoEmail, /e-?mail|correo/i);
      assert.match(catalog.app.alerts.lede, /e-?mail|correo/i);
    }
  });

  it("the public alert and report pages no longer promise email without a condition", () => {
    for (const catalog of [en, pt, es]) {
      const { alerts, reports } = catalog.site.items;
      assert.match(alerts.lede, /set up|configurad/i);
      assert.match(reports.lede, /set up|configurad/i);
      assert.match(reports.note, /set up|configurad/i);
      assert.match(catalog.site.figures.reports.caption, /set up|configurad/i);
      assert.doesNotMatch(catalog.site.figures.alerts.sent, /e-?mail|correo/i);
    }
  });
});
