import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
  load: (url, context, nextLoad) => (url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : nextLoad(url, context)),
});

const { DeleteAccountForm } = await import("./forms");

function render(locale: string, plan: boolean): string {
  const messages = JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as Messages & { app: { telas: { accountForms: Record<string, string> } } };
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="America/Sao_Paulo">
      <DeleteAccountForm dono plan={plan} />
    </NextIntlClientProvider>,
  );
  return html.includes(messages.app.telas.accountForms.deletePlanEnds!) ? "notice" : "none";
}

describe("delete account form", () => {
  it("says the monthly plan ends now only when there is one", () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      assert.equal(render(locale, true), "notice", locale);
      assert.equal(render(locale, false), "none", locale);
    }
  });
});
