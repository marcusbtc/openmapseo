import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { ReportRow } from "../list/report-list-model";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

process.env.DATABASE_URL = `file:${path.join(tmpdir(), "email-off-unused.db")}`;

const { ReportOptionsBody } = await import("../list/report-options");

type ReportMessages = Messages & { app: { clientReports: Record<string, string> } };
const read = (locale: string) => JSON.parse(readFileSync(new URL(`../../../../messages/${locale}.json`, import.meta.url), "utf8")) as ReportMessages;
const MESSAGES = { en: read("en"), "pt-BR": read("pt-BR"), es: read("es") };
type Locale = keyof typeof MESSAGES;

const ROW: ReportRow = {
  id: "p1",
  name: "Padaria do Largo",
  city: "Vale Verde",
  language: "en",
  state: "ready",
  stateNote: "Ready to share",
  report: { id: "r1", page: "/report/x?v=app", share: "https://app.example/report/x", pdf: "/report/x/pdf", locked: false, error: null },
  schedule: { emails: "owner@example.com", day: 5, active: true, next: "5 Jan 2027" },
  hideNext: false,
  contacts: null,
  place: null,
  missing: [],
 
  months: [],
};

function render(locale: Locale, emailOn: boolean): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <ReportOptionsBody row={ROW} month="November" emailOn={emailOn} />
    </NextIntlClientProvider>,
  );
}

function tag(html: string, pattern: RegExp): string {
  const match = pattern.exec(html);
  assert.ok(match, `${pattern} not found`);
  return match[0];
}

describe("client reports without an email provider", () => {
  it("says email is not set up and disables sending and the monthly schedule", () => {
    for (const locale of Object.keys(MESSAGES) as Locale[]) {
      const html = render(locale, false);
      const off = MESSAGES[locale].app.clientReports.emailOff;
      assert.ok(html.includes(off), locale);
      assert.match(tag(html, /<button type="submit" class="oml-btn2 oml-sm"[^>]*>/), /disabled=""/);
      assert.match(tag(html, /<textarea[^>]*name="emails"[^>]*>/), /disabled=""/);
      assert.match(tag(html, /<input type="checkbox"[^>]*name="ativo"[^>]*>/), /disabled=""/);
      assert.doesNotMatch(html, /name="send"/);
    }
  });

  it("offers email sending as before once a provider is set up", () => {
    for (const locale of Object.keys(MESSAGES) as Locale[]) {
      const html = render(locale, true);
      assert.ok(!html.includes(MESSAGES[locale].app.clientReports.emailOff), locale);
      assert.doesNotMatch(tag(html, /<button type="submit" class="oml-btn2 oml-sm"[^>]*>/), /disabled=""/);
      assert.doesNotMatch(tag(html, /<textarea[^>]*name="emails"[^>]*>/), /disabled=""/);
      assert.doesNotMatch(tag(html, /<input type="checkbox"[^>]*name="ativo"[^>]*>/), /disabled=""/);
      assert.match(tag(html, /<button[^>]*name="send"[^>]*>/), /class="oml-btn oml-sm"/);
    }
  });

  it("the reports screen reads the email check and swaps the lede and the notice", () => {
    const page = readFileSync(new URL("../../../app/app/reports/page.tsx", import.meta.url), "utf8");
    assert.match(page, /emailReady\(\)/);
    assert.match(page, /emailOn \? t\("lede"\) : t\("ledeNoEmail"\)/);
    assert.match(page, /t\("emailOff"\)/);
    assert.match(page, /emailOn=\{emailOn\}/);
    for (const locale of Object.keys(MESSAGES) as Locale[]) {
      const texts = MESSAGES[locale].app.clientReports;
      assert.doesNotMatch(texts.ledeNoEmail, /e-?mail|correo/i, locale);
      assert.match(texts.lede, /e-?mail|correo/i, locale);
    }
  });
});
