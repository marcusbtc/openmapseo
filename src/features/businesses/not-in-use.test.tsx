import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { NotInUseNotice } from "./not-in-use";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Messages;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

const render = (node: ReactNode, loc: Loc = "en") =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={loc} messages={MSG[loc]} timeZone="America/Sao_Paulo">
      {node}
    </NextIntlClientProvider>,
  );

describe("businesses that Google returned but are not in use", () => {
  it("says how many Google returned and how many are not in use, with a link to the list", () => {
    const h = render(<NotInUseNotice use={{ listed: 23, inUse: 7 }} />);
    assert.match(h, /Google returned 23 businesses\. 16 businesses are not in use\. <a href="\/app\/connections\/businesses">Choose which ones to use<\/a>/);
  });

  it("uses the singular and the three languages", () => {
    assert.match(render(<NotInUseNotice use={{ listed: 1, inUse: 0 }} />), /Google returned 1 business\. 1 business is not in use\./);
    assert.match(render(<NotInUseNotice use={{ listed: 23, inUse: 7 }} />, "pt-BR"), /O Google devolveu 23 empresas\. 16 empresas não estão em uso\. <a [^>]+>Escolha quais usar/);
    assert.match(render(<NotInUseNotice use={{ listed: 23, inUse: 7 }} />, "es"), /Google devolvió 23 negocios\. 16 negocios no están en uso\. <a [^>]+>Elige cuáles usar/);
  });

  it("says nothing when every business is in use or the list is empty", () => {
    assert.equal(render(<NotInUseNotice use={{ listed: 7, inUse: 7 }} />), "");
    assert.equal(render(<NotInUseNotice use={{ listed: 0, inUse: 0 }} />), "");
  });
});
