import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { ListedLocation } from "@/platform/google-business/locations-selection";
import { PrimaryPicker } from "./main-business";
import { BusinessPicker } from "./picker";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Messages & { app: { empresas: Record<string, unknown> } };
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

const l = (id: string, title: string, extra: Partial<ListedLocation> = {}): ListedLocation => ({
  id,
  contaGoogle: "accounts/1",
  contaNome: "Ana Exemplo",
  contaTipo: "PERSONAL",
  title: title,
  endereco: "Rua Exemplo 10, Foz do Iguaçu, PR",
  city: "Foz do Iguaçu",
  category: "Pet store",
  verificada: true,
  fechada: false,
  selecionada: false,
  ...extra,
});

const LOCATIONS: ListedLocation[] = [
  l("a", "Beta Pet", { selecionada: true }),
  l("b", "Alfa Pet"),
  l("c", "Gama Vet", { contaGoogle: "accounts/2", contaNome: "Grupo Foz", contaTipo: "LOCATION_GROUP", verificada: false }),
  l("d", "Delta Antiga", { contaGoogle: "accounts/2", contaNome: "Grupo Foz", contaTipo: "LOCATION_GROUP", fechada: true, endereco: null, city: null }),
];

const action = async () => ({ ok: true as const });

function html(loc: Loc, extra: { podeEditar?: boolean; primeiraVez?: boolean } = {}) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={loc} messages={MSG[loc]} timeZone="America/Sao_Paulo">
      <BusinessPicker locais={LOCATIONS} listedAt="3 de dez., 18:00" podeEditar={extra.podeEditar ?? true} primeiraVez={extra.primeiraVez ?? false} listNotice={null} save={action} update={action} />
    </NextIntlClientProvider>,
  );
}

function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe("business selection (screen)", () => {
  it("groups by account, with a checkbox per business and the chosen one already checked", () => {
    const h = html("pt-BR");
    assert.equal((h.match(/data-account="/g) ?? []).length, 2);
    assert.ok(h.indexOf("Ana Exemplo") < h.indexOf("Grupo Foz"), "pessoal primeiro");
    assert.equal((h.match(/type="checkbox"/g) ?? []).length, 4);
    assert.equal((h.match(/checked=""/g) ?? []).length, 1);
    assert.ok(h.indexOf("Alfa Pet") < h.indexOf("Beta Pet"), "ordem alfabética dentro da conta");
    assert.match(h, /Ana Exemplo · Conta pessoal<\/h2><span class="oml-s oml-mono">1 de 2</);
    assert.match(h, /Grupo Foz · Grupo de empresas<\/h2><span class="oml-s oml-mono">0 de 2</);
  });

  it("shows search, summary and save/update; save starts disabled (nothing changed)", () => {
    const h = html("pt-BR");
    assert.match(h, /type="search"/);
    assert.match(h, /1 de 4 em uso/);
    assert.match(h, /1 marcada/);
    assert.match(h, /Lista lida em 3 de dez\., 18:00/);
    assert.match(h, /<button type="button" class="oml-btn" disabled="">Salvar seleção/);
    assert.match(h, />Atualizar lista</);
    assert.match(h, />Marcar todas</);
  });

  it("a closed, unverified or address-less business shows one short word", () => {
    const h = html("pt-BR");
    assert.match(h, /Não verificada/);
    assert.match(h, /Fechada/);
    assert.match(h, /Sem endereço/);
  });

  it("a non-owner only views: disabled boxes and no buttons", () => {
    const h = html("pt-BR", { podeEditar: false });
    assert.equal((h.match(/disabled=""/g) ?? []).length, 4);
    assert.doesNotMatch(h, /Salvar seleção|Atualizar lista|Marcar todas/);
    assert.match(h, /Só o dono da conta escolhe as empresas/);
  });

  it("first time: asks to pick", () => {
    assert.match(html("pt-BR", { primeiraVez: true }), /Perfil da Empresa no Google conectado\. Marque as empresas/);
    assert.doesNotMatch(html("pt-BR"), /data-businesses="first-time"/);
  });

  it("EN and ES without stray Portuguese", () => {
    const pt = /Salvar|Atualizar|Conta pessoal|Não verificada|Fechada|Lista lida|em uso|Sem endereço/;
    for (const loc of ["en", "es"] as const) {
      const h = html(loc, { primeiraVez: true }).replace(/Rua Exemplo|Foz do Iguaçu|Alfa Pet|Beta Pet|Gama Vet|Delta Antiga|Ana Exemplo|Grupo Foz|Pet store|<[^>]*>/g, " ");
      assert.doesNotMatch(h, pt, loc);
    }
    assert.match(html("en"), /Personal account<\/h2><span class="oml-s oml-mono">1 of 2</);
    assert.match(html("es"), /Cuenta personal<\/h2><span class="oml-s oml-mono">1 de 2</);
    assert.match(html("en"), /Save selection/);
    assert.match(html("es"), /Guardar selección/);
  });

  it("the three languages have the same keys, none empty, and every account kind has a name", () => {
    const base = leaves(MSG["pt-BR"].app.empresas).sort();
    assert.deepEqual(leaves(MSG.en.app.empresas).sort(), base);
    assert.deepEqual(leaves(MSG.es.app.empresas).sort(), base);
    for (const loc of Object.keys(MSG) as Loc[]) {
      for (const k of base) {
        const v = k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], MSG[loc].app.empresas);
        assert.ok(typeof v === "string" && v.trim(), `${loc} ${k}`);
      }
      for (const kind of ["PERSONAL", "LOCATION_GROUP", "ORGANIZATION", "USER_GROUP", "OUTRO"]) assert.ok(base.includes(`type.${kind}`));
    }
  });
});

describe("primary business picker", () => {
  const options = [{ id: "p1", nome: "Alfa Pet", cidade: "Foz do Iguaçu" }, { id: "p2", nome: "Beta Pet", cidade: null }];
  const render = (extra: { comGoogle: boolean; options?: typeof options }) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="pt-BR" messages={MSG["pt-BR"]} timeZone="America/Sao_Paulo">
        <PrimaryPicker options={extra.options ?? options} atual="p2" swap={action} podeEditar comGoogle={extra.comGoogle} />
      </NextIntlClientProvider>,
    );

  it("with more than one business, shows the list with the current one chosen and the manage shortcut", () => {
    const h = render({ comGoogle: true });
    assert.match(h, /<option value="p2" selected="">Beta Pet<\/option>/);
    assert.match(h, /Alfa Pet · Foz do Iguaçu/);
    assert.match(h, /href="\/app\/connections\/businesses"/);
  });

  it("with one business and no Google connected, shows nothing", () => {
    assert.equal(render({ comGoogle: false, options: options.slice(0, 1) }), "");
  });
});

describe("business selection (style)", () => {
  const readFrom = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const css = readFrom("./picker.css") + readFrom("./businesses.css");
  it("no gradient, shadow or glow; rows only with a thin rule", () => {
    assert.doesNotMatch(css, /gradient|box-shadow|text-shadow|filter:/);
    assert.match(css, /\.biz-oml-list li \+ li \{[^}]*border-top: 1px solid var\(--oml-line\)/);
    assert.doesNotMatch(css, /\.biz-oml-line \{[^}]*background/);
  });
});
