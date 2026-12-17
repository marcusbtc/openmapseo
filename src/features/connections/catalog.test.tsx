import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { AccountApiPanel } from "@/features/account-api/panel";
import { translator } from "@/platform/i18n/translator";

import { networkCatalog } from "./catalog";

const LOCALES = ["en", "pt-BR", "es"] as const;
const messages = (locale: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as Messages;
const noAction = async () => ({ ok: true as const });

describe("connections in the screen language", () => {
  it("names the Google Business Profile card in each language", () => {
    const names = LOCALES.map((locale) => networkCatalog(translator(locale, "app.redes")).GOOGLE_BUSINESS.label);
    assert.deepEqual(names, ["Google Business Profile", "Perfil da Empresa no Google", "Perfil de Empresa de Google"]);
  });

  it("says once, in the screen language, that tool descriptions stay in English for agents", () => {
    const tools = [{ name: "run_health", scope: "run" as const, description: "Reads the profile. Costs 3 credits." }];
    const notes = LOCALES.map((locale) => {
      const html = renderToStaticMarkup(
        <NextIntlClientProvider locale={locale} messages={messages(locale)} timeZone="America/Sao_Paulo">
          <AccountApiPanel accountKeys={[]} tools={tools} base="http://localhost:3000" canEdit={false} now={0} actions={{ create: async () => ({ ok: false as const, message: "" }), revoke: noAction }} />
        </NextIntlClientProvider>,
      );
      const note = html.match(/<p class="oml-s" data-tools-language="">([^<]*)<\/p>/);
      assert.ok(note, `${locale}: the tools note is missing`);
      return note[1];
    });
    assert.equal(new Set(notes).size, 3);
    assert.match(notes[0] ?? "", /English/);
  });
});
