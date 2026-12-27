import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { TeamRole } from "@/platform/auth/roles";
import type { MemberView } from "./view";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
  load: (url, context, nextLoad) => (url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : nextLoad(url, context)),
});

const { EditDialog } = await import("./forms");

function dialog(role: TeamRole, keyCount: number, locale = "en"): string {
  const messages = JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as Messages;
  const member: MemberView = { id: "m", name: "Ana Lima", email: "ana@example.com", photo: null, role, clientIds: [], keyCount };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <EditDialog action={async () => null} remove={async () => {}} member={member} clients={[]} onDone={() => {}} onClose={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe("editing a person who created API keys", () => {
  it("says what happens to the keys before the person is removed or gets a lower role", () => {
    assert.ok(dialog("gerente", 1).includes("Ana created 1 API key. It stops working if you remove this person or change the role to Analyst or Viewer."));
    assert.ok(dialog("dono", 2).includes("Ana created 2 API keys. They stop working if you remove this person or change the role to Analyst or Viewer."));
    assert.ok(dialog("gerente", 2, "pt-BR").includes("Ana criou 2 chaves de API. Elas param de funcionar se você remover a pessoa ou mudar o papel para Analista ou Leitor."));
    assert.ok(dialog("gerente", 2, "es").includes("Ana creó 2 claves de API. Dejan de funcionar si quitas a la persona o cambias el rol a Analista o Lector."));
  });

  it("says nothing when no key works for that person", () => {
    for (const html of [dialog("gerente", 0), dialog("analista", 1), dialog("leitor", 1)]) assert.ok(!html.includes("API key"));
  });
});
