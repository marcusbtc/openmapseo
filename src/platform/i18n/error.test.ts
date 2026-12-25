import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { TranslatableError } from "./error";
import { currentLanguage, errorText } from "./server";
import { translator } from "./translator";

type Tree = { [key: string]: string | Tree };

function leaves(no: Tree, prefix = ""): string[] {
  return Object.entries(no).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : leaves(v, `${prefix}${k}.`)));
}

describe("server messages", () => {
  it("exist in the 3 languages", () => {
    const base = leaves((en as unknown as Tree).servidor as Tree).sort();
    assert.ok(base.length > 100);
    assert.deepEqual(leaves((ptBR as unknown as Tree).servidor as Tree).sort(), base);
    assert.deepEqual(leaves((es as unknown as Tree).servidor as Tree).sort(), base);
  });

  it("the error comes out in English and translates in the requested language", async () => {
    const e = new TranslatableError("servidor.redes", "limiteTempo", { time: "5 min" }, "X: ");
    assert.equal(e.message, "X: API limit reached. Try again in 5 min.");
    assert.equal(e.translated(translator("pt-BR", "servidor.redes")), "X: limite da API atingido. Tente de novo em 5 min.");
    assert.equal(e.translated(translator("es", "servidor.redes")), "X: se alcanzó el límite de la API. Inténtalo de nuevo en 5 min.");
  });

  it("outside a request uses English", async () => {
    assert.equal(await currentLanguage(), "en");
    assert.equal(await errorText(new TranslatableError("servidor.acesso", "plano")), "Choose a monthly plan or pay as you go to continue.");
    assert.equal(await errorText(new Error("cru")), "cru");
    assert.equal(await errorText("x"), null);
  });

  it("alerts summary plural", () => {
    const t = translator("pt-BR", "servidor.alertas");
    assert.equal(t("conferido", { checked: 1, attempted: 1, added: 2 }), "Conferido: 1 de 1 perfil, 2 alertas novos.");
  });
});
