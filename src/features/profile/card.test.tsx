import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { buildCard } from "@/features/gbp/card";
import type { ProfileView } from "@/features/gbp/record";
import { auditProfile, parseProfile } from "@/features/health/health";
import type { Translate } from "@/features/health/types";
import { ProfileCard, Identifiers, NoProfile, LatestReading } from "./card";
import { Attributes, Description, Photos, Hours, NoDetails, Services } from "./overview";

type Msg = { app: { profile: Record<string, string>; pre: { report: { attribute: Record<string, string> } } } } & Messages;
const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Msg;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

function translator(loc: Loc): Translate {
  return createTranslator({ locale: loc, messages: MSG[loc] as Messages, namespace: "app.profile" }) as unknown as Translate;
}

function statusTranslator(loc: Loc): Translate {
  return createTranslator({ locale: loc, messages: MSG[loc] as Messages, namespace: "app.status" }) as unknown as Translate;
}

function profile(partial: Partial<ProfileView> = {}): ProfileView {
  return {
    id: "p1", nome: "Pet Shop Exemplo", cidade: "Foz do Iguaçu", endereco: "R. Exemplo, 123 - Centro", telefone: "+55 45 99999-0000", site: "petshopexemplo.example",
    categoria: "Pet store", categoriasAdicionais: ["Pet groomer"], placeId: "ChIJexemplo0001", cid: null, linkMaps: "https://www.google.com/maps?cid=1", reivindicado: true,
    notaCentesimos: 460, totalAvaliacoes: 128, origem: "dataforseo", favorite: true, costMicroUsd: 5400, atualizadaEm: new Date("2026-11-20T12:00:00Z"), ...partial,
  };
}

function reading() {
  const parsed = parseProfile({
    placeId: "ChIJexemplo0001", name: "Pet Shop Exemplo", claimed: true, primaryCategory: "Pet store", additionalCategories: [], description: "Banho e tosa.", phone: "+55 45 99999-0000",
    site: "petshopexemplo.example", daysWithHours: 6, fullAddress: true, photoCount: 12, hasCover: true, googleRating: 4.6, reviewCount: 128, attributes: [], services: ["Banho"],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("leitura");
  return { lidaEm: new Date("2026-12-02T17:20:00Z"), nota: 83, perfil: parsed.profile };
}

function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe("profile messages", () => {
  it("the three languages have the same keys and none empty", () => {
    const base = leaves(MSG["pt-BR"].app.profile).sort();
    assert.ok(base.length > 50);
    assert.deepEqual(leaves(MSG.en.app.profile).sort(), base);
    assert.deepEqual(leaves(MSG.es.app.profile).sort(), base);
    for (const loc of Object.keys(MSG) as Loc[]) for (const k of base) assert.ok(MSG[loc].app.profile[k]?.trim(), `${loc} ${k}`);
  });

  it("does not promise a charge that does not exist: connecting is free and the pack only records", () => {
    for (const loc of Object.keys(MSG) as Loc[]) {
      assert.match(MSG[loc].app.profile.formLede, loc === "pt-BR" ? /não cobra créditos/ : loc === "en" ? /does not charge credits/ : /no cobra créditos/);
    }
  });
});

describe("profile screen", () => {
  it("with a recent reading, the card completes what was missing (the value stays closed, without repeating the source)", () => {
    const card = buildCard(profile({ telefone: null, notaCentesimos: null, totalAvaliacoes: null }), reading());
    const html = renderToStaticMarkup(<ProfileCard cartao={card} t={translator("pt-BR")} ts={statusTranslator("pt-BR")} locale="pt-BR" />);
    assert.match(html, /Pet Shop Exemplo/);
    assert.match(html, /Foz do Iguaçu/);
    assert.match(html, /\+55 45 99999-0000/);
    assert.doesNotMatch(html, /da leitura de/);
    assert.match(html, /4,6 · 128 avaliações/);
    assert.match(html, /Lido no Google/);
    assert.doesNotMatch(html, /data-profile="typed"/);
    assert.doesNotMatch(html, /US\$/);
    assert.match(html, /Informações básicas/);
    assert.match(html, /Outras categorias/);
  });

  it("a typed profile, without city or reading: says what is missing instead of inventing", () => {
    const card = buildCard(profile({ origem: "manual", cidade: null, endereco: null, telefone: null, site: null, categoria: null, categoriasAdicionais: [], reivindicado: null, notaCentesimos: null, totalAvaliacoes: null, placeId: null, linkMaps: null }), null);
    const html = renderToStaticMarkup(<ProfileCard cartao={card} t={translator("pt-BR")} ts={statusTranslator("pt-BR")} locale="pt-BR" />);
    assert.match(html, /data-profile="typed"/);
    assert.match(html, /data-profile="no-city"/);
    assert.match(html, /Cidade não informada/);
    assert.equal((html.match(/data-field="[a-z]+" data-state="unknown"/g) ?? []).length, 6);
    assert.match(html, /aria-label="Ok: 0\. Parcial: 0\. Faltando: 0\. Desconhecido: 6\."/);
    assert.match(html, /Ainda não foi lido no Google: faça uma leitura em Saúde do perfil\./);
    assert.doesNotMatch(html, /Ainda não lido\. Faça/);
    assert.doesNotMatch(html, /data-state="missing"/);
    assert.doesNotMatch(html, /Faltando no Google/);
    assert.doesNotMatch(html, /Place ID/);
    assert.doesNotMatch(html, /href=/);
  });

  it("a profile read on Google: only a field that needs attention carries the state word, missing in red", () => {
    const card = buildCard(profile({ telefone: null, site: null, reivindicado: false }), null);
    assert.deepEqual(card.states, { endereco: "ok", categoria: "ok", telefone: "falta", site: "falta", reivindicado: "falta", nota: "ok" });
    assert.deepEqual(card.count, { ok: 3, parcial: 0, falta: 3, desconhecido: 0 });
    const html = renderToStaticMarkup(<ProfileCard cartao={card} t={translator("pt-BR")} ts={statusTranslator("pt-BR")} locale="pt-BR" />);
    const order = [...html.matchAll(/data-field="([a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(order, ["category", "address", "phone", "website", "claimed", "rating"]);
    const rows = [...html.matchAll(/<div class="oml-li profile-li" data-field="[a-z]+" data-state="(ok|missing)">(.*?)<\/div>/g)];
    assert.equal(rows.length, 6);
    for (const [, state, body] of rows) {
      if (state === "ok") assert.doesNotMatch(body, /profile-state/);
      else assert.match(body, /class="profile-state oml-bad" data-state="missing">Faltando</);
    }
    assert.match(html, /Faltando no Google/);
    assert.match(html, /role="img" aria-label="Ok: 3\. Parcial: 0\. Faltando: 3\. Desconhecido: 0\."/);
  });

  it("a profile from Google Business: already read on Google (empty field is missing), the rating is still unknown and it is not 'typed'", () => {
    const card = buildCard(profile({ origem: "google_empresa", telefone: null, notaCentesimos: null, totalAvaliacoes: null }), null);
    assert.equal(card.states.telefone, "falta");
    assert.equal(card.states.nota, "desconhecido");
    assert.equal(card.states.endereco, "ok");
    const html = renderToStaticMarkup(<ProfileCard cartao={card} t={translator("pt-BR")} ts={statusTranslator("pt-BR")} locale="pt-BR" />);
    assert.doesNotMatch(html, /data-profile="typed"/);
    assert.match(html, /Perfil da Empresa no Google/);
    const parsed = buildCard(profile({ origem: "google_empresa", notaCentesimos: null, totalAvaliacoes: null }), reading());
    assert.equal(parsed.states.nota, "ok");
  });

  it("claimed that the reading did not report is unknown, never missing", () => {
    const card = buildCard(profile({ reivindicado: null }), null);
    assert.equal(card.states.reivindicado, "desconhecido");
    const html = renderToStaticMarkup(<ProfileCard cartao={card} t={translator("pt-BR")} ts={statusTranslator("pt-BR")} locale="pt-BR" />);
    const row = html.match(/<div class="oml-li profile-li" data-field="claimed" data-state="unknown">(.*?)<\/div>/);
    assert.ok(row);
    assert.match(row[1], /data-state="unknown">Desconhecido</);
    assert.match(row[1], /<span class="profile-value"><\/span>/);
    assert.match(html, /Desconhecido: 1\./);
  });

  it("the reading count keeps unknown apart and the latest reading does not repeat the summary", () => {
    const card = buildCard(profile(), reading());
    assert.deepEqual(card.leitura?.count, { ok: 8, parcial: 2, falta: 1, desconhecido: 0 });
    const without = buildCard(profile(), (() => { const l = reading(); return { ...l, perfil: { ...l.perfil, claimed: null } }; })());
    assert.equal(without.leitura?.count.desconhecido, 1);
    assert.equal(without.leitura?.count.falta, 1);
    const html = renderToStaticMarkup(<LatestReading cartao={without} t={translator("pt-BR")} locale="pt-BR" />);
    assert.doesNotMatch(html, /state-bar|state-summary/);
  });

  it("the latest reading is a number: the score, what it is out of and when it was read", () => {
    const card = buildCard(profile(), reading());
    const html = renderToStaticMarkup(<LatestReading cartao={card} t={translator("pt-BR")} locale="pt-BR" />);
    assert.match(html, /<strong>83<\/strong>/);
    assert.match(html, /de 100 · lida em 2 de dez\./);
    assert.doesNotMatch(html, /perfil-fatos|12 fotos|href=|<svg/);
    assert.equal(renderToStaticMarkup(<LatestReading cartao={buildCard(profile(), null)} t={translator("pt-BR")} locale="pt-BR" />), "");
  });

  it("without a reading: one sentence and one action, which leads to Health, where the price is", () => {
    const html = renderToStaticMarkup(<NoDetails t={translator("pt-BR")} />);
    assert.match(html, /data-profile="no-details"/);
    assert.equal((html.match(/<p /g) ?? []).length, 1);
    assert.equal((html.match(/<a /g) ?? []).length, 1);
    assert.match(html, /<a class="oml-btn" href="\/app\/health">Ler o perfil<\/a>/);
    assert.doesNotMatch(html, /crédito/);
  });

  it("without a profile: an honest empty state", () => {
    const html = renderToStaticMarkup(<NoProfile t={translator("es")} />);
    assert.match(html, /Ningún perfil conectado/);
    assert.match(html, /data-profile="no-profile"/);
  });

  it("EN and ES leave no stray Portuguese", () => {
    const pt = /Endereço|Telefone|Reivindicado|Não informado|Origem|Lido no Google|Atualizado em|Cidade não|leitura/;
    for (const loc of ["en", "es"] as const) {
      const card = buildCard(profile({ telefone: null }), reading());
      const html = (
        renderToStaticMarkup(<ProfileCard cartao={card} t={translator(loc)} ts={statusTranslator(loc)} locale={loc} />) +
        renderToStaticMarkup(<LatestReading cartao={card} t={translator(loc)} locale={loc} />) +
        renderToStaticMarkup(<NoDetails t={translator(loc)} />)
      ).replace(/<[^>]*>/g, " ");
      assert.doesNotMatch(html, pt, loc);
    }
    const en = renderToStaticMarkup(<ProfileCard cartao={buildCard(profile(), null)} t={translator("en")} ts={statusTranslator("en")} locale="en" />);
    assert.match(en, /Google rating/);
    assert.match(en, /4\.6 · 128 reviews/);
    assert.match(en, /More categories<\/span><span class="profile-value">Pet groomer</);
  });
});

describe("profile details read", () => {
  const details = () => {
    const l = reading();
    return { perfil: l.perfil, states: Object.fromEntries(auditProfile(l.perfil).items.map((i) => [i.id, i.estado])) };
  };

  it("shows only what the reading brought: description with count, services, hours in days and photos", () => {
    const t = translator("pt-BR");
    const ts = statusTranslator("pt-BR");
    const d = details();
    const html = [Description, Services, Hours, Photos].map((C) => renderToStaticMarkup(<C d={d} t={t} ts={ts} />)).join("") + renderToStaticMarkup(<Attributes d={d} t={t} ts={ts} locale="pt-BR" />);
    assert.match(html, /Banho e tosa\./);
    assert.match(html, /13 de 750 caracteres/);
    assert.match(html, /<li class="oml-chip profile-chip">Banho<\/li>/);
    assert.match(html, /Nenhum atributo marcado no Google</);
    assert.match(html, /Horário em 6 de 7 dias/);
    assert.match(html, /12 fotos/);
    assert.match(html, /Foto de capa definida/);
    assert.doesNotMatch(html, /\d{1,2}:\d{2}/, "não inventa horários");
  });

  it("names the Google attributes in the screen language and keeps unknown ones readable", () => {
    const d = details();
    const withAttributes = { ...d, perfil: { ...d.perfil, attributes: ["has_wheelchair_accessible_entrance", "has_wheelchair_accessible_seating", "has_rooftop_garden"] } };
    const chips = (loc: Loc) => [...renderToStaticMarkup(<Attributes d={withAttributes} t={translator(loc)} ts={statusTranslator(loc)} locale={loc} />).matchAll(/<li class="oml-chip profile-chip">([^<]*)<\/li>/g)].map((m) => m[1]);
    assert.deepEqual(chips("pt-BR"), ["Entrada acessível para cadeirantes", MSG["pt-BR"].app.pre.report.attribute.has_wheelchair_accessible_seating, "Rooftop garden"]);
    assert.deepEqual(chips("es"), ["Entrada accesible para sillas de ruedas", MSG.es.app.pre.report.attribute.has_wheelchair_accessible_seating, "Rooftop garden"]);
    assert.deepEqual(chips("en"), ["Wheelchair accessible entrance", "Wheelchair accessible seating", "Rooftop garden"]);
  });

  it("identifiers stay folded, and the no-reading notice leads to a screen that exists", () => {
    const t = translator("en");
    const card = buildCard(profile(), null);
    const ids = renderToStaticMarkup(<Identifiers cartao={card} t={t} locale="en" />);
    assert.match(ids, /^<details class="profile-fold" data-profile="ids"><summary>Identifiers<\/summary>/);
    assert.match(ids, /ChIJexemplo0001/);
    assert.match(renderToStaticMarkup(<NoDetails t={t} />), /href="\/app\/health"/);
    assert.match(renderToStaticMarkup(<NoProfile t={t} manage />), /href="\/app\/connections\/businesses"/);
  });
});
