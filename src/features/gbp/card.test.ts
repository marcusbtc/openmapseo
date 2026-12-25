import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ProfileView } from "./record";
import { buildCard, type CardReading } from "./card";
import { parseProfile } from "@/features/health/health";

function profile(partial: Partial<ProfileView> = {}): ProfileView {
  return {
    id: "p1",
    nome: "Pet Shop Exemplo",
    cidade: "Foz do Iguaçu",
    endereco: "R. Exemplo, 123 - Centro, Foz do Iguaçu - PR",
    telefone: "+55 45 99999-0000",
    site: "petshopexemplo.example",
    categoria: "Pet store",
    categoriasAdicionais: ["Pet groomer", "Pet store"],
    placeId: "ChIJexemplo0001",
    cid: null,
    linkMaps: "https://www.google.com/maps?cid=1",
    reivindicado: true,
    notaCentesimos: 460,
    totalAvaliacoes: 128,
    origem: "dataforseo",
    favorite: true,
    costMicroUsd: 5400,
    updatedAt: new Date("2026-11-20T12:00:00Z"),
    ...partial,
  };
}

function reading(when: string, partial: Record<string, unknown> = {}): CardReading {
  const read = parseProfile({
    placeId: "ChIJexemplo0001",
    name: "Pet Shop Exemplo",
    claimed: false,
    primaryCategory: "Pet groomer",
    additionalCategories: ["Pet store"],
    description: "Banho e tosa.",
    phone: "+55 45 3333-0000",
    site: "https://novo.example",
    daysWithHours: 6,
    fullAddress: true,
    photoCount: 12,
    hasCover: true,
    googleRating: 4.8,
    reviewCount: 140,
    attributes: ["a", " "],
    services: ["Banho", "Tosa"],
    ...partial,
  });
  assert.equal(read.ok, true);
  if (!read.ok) throw new Error("leitura");
  return { readAt: new Date(when), rating: 80, profile: read.profile };
}

describe("profile card", () => {
  it("without a reading, shows only what was stored, without repeating the primary in the extras", () => {
    const c = buildCard(profile(), null);
    assert.equal(c.reading, null);
    assert.deepEqual(c.category, { value: { principal: "Pet store", extras: ["Pet groomer"] }, source: "perfil" });
    assert.deepEqual(c.rating, { value: { value: 4.6, total: 128 }, source: "perfil" });
    assert.equal(c.phone?.source, "perfil");
  });

  it("typed profile without a reading: nothing invented, all null", () => {
    const c = buildCard(
      profile({ origem: "manual", endereco: null, telefone: null, site: null, categoria: null, categoriasAdicionais: [], reivindicado: null, notaCentesimos: null, totalAvaliacoes: null, placeId: null, linkMaps: null }),
      null,
    );
    assert.equal(c.source, "manual");
    for (const field of [c.category, c.phone, c.site, c.claimed, c.rating, c.address, c.placeId, c.linkMaps]) assert.equal(field, null);
  });

  it("a newer reading beats the stored one and says where it came from", () => {
    const c = buildCard(profile(), reading("2026-12-02T17:00:00Z"));
    assert.deepEqual(c.phone, { value: "+55 45 3333-0000", source: "leitura" });
    assert.deepEqual(c.claimed, { value: false, source: "leitura" });
    assert.deepEqual(c.rating, { value: { value: 4.8, total: 140 }, source: "leitura" });
    assert.deepEqual(c.category?.value, { principal: "Pet groomer", extras: ["Pet store"] });
    assert.equal(c.address, "R. Exemplo, 123 - Centro, Foz do Iguaçu - PR");
  });

  it("an older reading only fills what is missing", () => {
    const c = buildCard(profile({ telefone: null, notaCentesimos: null, totalAvaliacoes: null }), reading("2026-10-01T12:00:00Z"));
    assert.deepEqual(c.phone, { value: "+55 45 3333-0000", source: "leitura" });
    assert.equal(c.rating?.source, "leitura");
    assert.equal(c.site?.source, "perfil");
    assert.equal(c.site?.value, "petshopexemplo.example");
    assert.equal(c.claimed?.source, "perfil");
  });

  it("unknown claimed in the reading does not erase the stored one", () => {
    const c = buildCard(profile(), reading("2026-12-02T17:00:00Z", { claimed: null }));
    assert.deepEqual(c.claimed, { value: true, source: "perfil" });
  });

  it("summarizes the reading: photos, services and attributes count only the filled ones", () => {
    const c = buildCard(profile(), reading("2026-12-02T17:00:00Z"));
    assert.deepEqual(c.reading, {
      count: { ok: 8, parcial: 2, falta: 1, desconhecido: 0 },
      readAt: new Date("2026-12-02T17:00:00Z"),
      healthScore: 80,
      photos: 12,
      services: 2,
      attributes: 1,
      daysWithHours: 6,
      descriptionLength: 13,
      hasCover: true,
    });
  });

  it("a blank city becomes null", () => {
    assert.equal(buildCard(profile({ cidade: "  " }), null).city, null);
  });
});
