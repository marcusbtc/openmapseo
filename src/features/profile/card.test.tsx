import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { buildCard } from "@/features/gbp/card";
import type { ProfileView } from "@/features/gbp/record";
import { parseProfile } from "@/features/health/health";
import type { Translate } from "@/features/health/types";
import { Identifiers, NoProfile } from "./card";

type Msg = { app: { profile: Record<string, unknown> & { formLede: string }; pre: { report: { attribute: Record<string, string> } } } } & Messages;
const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Msg;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

function translator(loc: Loc): Translate {
  return createTranslator({ locale: loc, messages: MSG[loc] as Messages, namespace: "app.profile" }) as unknown as Translate;
}

function profile(partial: Partial<ProfileView> = {}): ProfileView {
  return {
    id: "p1", nome: "Pet Shop Exemplo", cidade: "Foz do Iguaçu", endereco: "R. Exemplo, 123 - Centro", telefone: "+55 45 99999-0000", site: "petshopexemplo.example",
    categoria: "Pet store", categoriasAdicionais: ["Pet groomer"], placeId: "ChIJexemplo0001", cid: null, linkMaps: "https://www.google.com/maps?cid=1", reivindicado: true,
    notaCentesimos: 460, totalAvaliacoes: 128, origem: "dataforseo", favorite: true, costMicroUsd: 5400, updatedAt: new Date("2026-11-20T12:00:00Z"), ...partial,
  };
}

function reading() {
  const parsed = parseProfile({
    placeId: "ChIJexemplo0001", name: "Pet Shop Exemplo", claimed: true, primaryCategory: "Pet store", additionalCategories: [], description: "Banho e tosa.", phone: "+55 45 99999-0000",
    site: "petshopexemplo.example", daysWithHours: 6, fullAddress: true, photoCount: 12, hasCover: true, googleRating: 4.6, reviewCount: 128, attributes: [], services: ["Banho"],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("leitura");
  return { readAt: new Date("2026-12-02T17:20:00Z"), score: 83, profile: parsed.profile };
}

function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

function textAt(messages: Record<string, unknown>, path: string): string {
  return String(path.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], messages) ?? "");
}

describe("profile messages", () => {
  it("the three languages have the same keys and none empty", () => {
    const base = leaves(MSG["pt-BR"].app.profile).sort();
    assert.ok(base.length > 50);
    assert.deepEqual(leaves(MSG.en.app.profile).sort(), base);
    assert.deepEqual(leaves(MSG.es.app.profile).sort(), base);
    for (const loc of Object.keys(MSG) as Loc[]) for (const k of base) assert.ok(textAt(MSG[loc].app.profile, k).trim(), `${loc} ${k}`);
  });

  it("does not promise a charge that does not exist: connecting is free and the pack only records", () => {
    for (const loc of Object.keys(MSG) as Loc[]) {
      assert.match(MSG[loc].app.profile.formLede, loc === "pt-BR" ? /não cobra créditos/ : loc === "en" ? /does not charge credits/ : /no cobra créditos/);
    }
  });
});

describe("profile states", () => {
  it("a reading completes what the saved profile was missing", () => {
    const card = buildCard(profile({ telefone: null, notaCentesimos: null, totalAvaliacoes: null }), reading());
    assert.equal(card.phone?.value, "+55 45 99999-0000");
    assert.deepEqual(card.rating?.value, { value: 4.6, total: 128 });
  });

  it("a profile read on Google says which fields are missing", () => {
    const card = buildCard(profile({ telefone: null, site: null, reivindicado: false }), null);
    assert.deepEqual(card.states, { endereco: "ok", categoria: "ok", telefone: "falta", site: "falta", reivindicado: "falta", nota: "ok" });
    assert.deepEqual(card.count, { ok: 3, parcial: 0, falta: 3, desconhecido: 0 });
  });

  it("a profile from Google Business has empty fields missing and the rating unknown until a reading", () => {
    const linked = profile({ origem: "google_empresa", telefone: null, notaCentesimos: null, totalAvaliacoes: null });
    const card = buildCard(linked, null);
    assert.equal(card.states.telefone, "falta");
    assert.equal(card.states.nota, "desconhecido");
    assert.equal(card.states.endereco, "ok");
    assert.equal(buildCard(linked, reading()).states.nota, "ok");
  });

  it("claimed that the reading did not report is unknown, never missing", () => {
    assert.equal(buildCard(profile({ reivindicado: null }), null).states.reivindicado, "desconhecido");
  });

  it("the reading count keeps unknown apart", () => {
    assert.deepEqual(buildCard(profile(), reading()).reading?.count, { ok: 8, parcial: 2, falta: 1, desconhecido: 0 });
    const read = reading();
    const without = buildCard(profile(), { ...read, profile: { ...read.profile, claimed: null } });
    assert.equal(without.reading?.count.desconhecido, 1);
    assert.equal(without.reading?.count.falta, 1);
  });
});

describe("profile screen", () => {
  it("without a profile: an honest empty state that leads to a screen that exists", () => {
    const html = renderToStaticMarkup(<NoProfile t={translator("es")} />);
    assert.match(html, /Ningún perfil conectado/);
    assert.match(html, /data-profile="no-profile"/);
    assert.match(renderToStaticMarkup(<NoProfile t={translator("en")} manage />), /href="\/app\/connections\/businesses"/);
  });

  it("identifiers stay folded", () => {
    const ids = renderToStaticMarkup(<Identifiers card={buildCard(profile(), null)} t={translator("en")} locale="en" />);
    assert.match(ids, /^<details class="oml-fold oml-fold-box profile-fold" data-profile="ids"><summary>Identifiers<\/summary>/);
    assert.match(ids, /ChIJexemplo0001/);
  });
});
