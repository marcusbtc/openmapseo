import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";
import { translator } from "@/platform/i18n/translator";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { Destinations } = await import("./destinations");
const { WebhooksScreen } = await import("@/features/webhooks/screen");
const { alertItems } = await import("./alert-items");

type EmailView = import("./destinations").EmailView;
type AlertView = import("./service").AlertView;

const CATALOGS = { en, "pt-BR": pt, es } as const;
type Language = keyof typeof CATALOGS;
const LANGUAGES = Object.keys(CATALOGS) as Language[];

const inLanguage = (language: Language, node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={language} messages={CATALOGS[language] as unknown as Messages} timeZone="America/Sao_Paulo" onError={(error) => assert.fail(error.message)}>
      {node}
    </NextIntlClientProvider>,
  );

const email = (change: Partial<EmailView> = {}): EmailView => ({ ready: true, enabled: true, to: "a@example.com", recipients: ["a@example.com"], price: 1, ...change });
const hook = { id: "h1", kind: "slack" as const, name: "Front desk", urlHint: "hooks.slack.com/…abcd", active: true, last: { status: "failed" as const, when: "Dec 24", code: 404 } };

describe("where alerts go", () => {
  it("shows the price of an email before it is sent, in the three languages", () => {
    for (const language of LANGUAGES) {
      const html = inLanguage(language, <Destinations email={email()} hooks={[hook]} canAdd />);
      assert.match(html, /· 1 cr[eé]dit/i, language);
      assert.match(html, /404/, language);
      assert.match(html, /webhooks\?kind=slack/, language);
    }
  });

  it("says nothing about credits when emails are free", () => {
    for (const language of LANGUAGES) assert.doesNotMatch(inLanguage(language, <Destinations email={email({ price: 0 })} hooks={[hook]} canAdd />), /cr[eé]dit/i, language);
  });

  it("offers no email test while email is not set up", () => {
    const html = inLanguage("en", <Destinations email={email({ ready: false })} hooks={[]} canAdd />);
    assert.ok(html.includes(en.app.alerts.emailOff));
    assert.ok(!html.includes(en.app.alerts.sendTest));
  });

  it("blocks the email test while email is off", () => {
    assert.match(inLanguage("en", <Destinations email={email({ enabled: false })} hooks={[]} canAdd={false} />), /<button type="submit"[^>]*disabled=""/);
  });
});

describe("webhooks screen", () => {
  it("renders every text, the signature help included, in the three languages", () => {
    for (const language of LANGUAGES) assert.match(inLanguage(language, <WebhooksScreen rows={[]} locale={language} canAdd startKind="webhook" />), /v1=&lt;hex&gt;/, language);
  });

  it("opens on the destination picked on the alerts screen", () => {
    assert.match(inLanguage("en", <WebhooksScreen rows={[]} locale="en" canAdd startKind="discord" />), /<input type="radio" name="kind" checked="" value="discord"\/>/);
  });
});

describe("alert rows", () => {
  const t = translator("en", "app.alerts") as unknown as Parameters<typeof alertItems>[1];
  const formats = { day: new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }), time: new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone: "UTC" }) };
  const alert = (change: Partial<AlertView>): AlertView => ({ id: "a1", profileId: "p1", kind: "ficha", severity: "alto", title: "Listing changed", detail: {}, sentVia: ["email"], sendError: null, read: false, createdAt: "2026-12-24T12:00:00.000Z", ...change });
  const row = (change: Partial<AlertView>) => alertItems([alert(change)], t, translator("en", "alertas"), formats, new Set(["p1"]))[0]!;

  it("shows what each field was and what it is now", () => {
    assert.deepEqual(row({ detail: { changes: [{ field: "phone", before: "1234", after: null }] } }).changes, [{ field: "phone", before: "1234", after: "empty" }]);
  });

  it("links to the screen that solves it, on the business of the alert", () => {
    assert.deepEqual(row({ kind: "avaliacao_negativa" }).link, { href: "/app/reviews/queue?business=p1", label: "Open reviews" });
    assert.equal(row({ profileId: "removed" }).link, null);
  });

  it("explains an email that did not go out for lack of credits, in full or in part", () => {
    assert.equal(row({ sentVia: [], sendError: "no_credits" }).sendError, en.app.alerts.unpaid);
    assert.equal(row({ sendError: "b@example.com: refused | no_credits" }).sendError, `${en.app.alerts.someUnpaid} b@example.com: refused`);
  });
});
