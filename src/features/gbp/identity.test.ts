import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { coordinatesFromMapsLink } from "@/features/competitors/coordinates";

import { identityFromDataForSeo, manualIdentity } from "./identity";

const body = {
  tasks: [
    {
      result: [
        {
          items: [
            {
              title: "Pet Shop Exemplo",
              address: "Rua das Flores, 10, Foz do Iguaçu",
              phone: "+5545999990000",
              domain: "petshopexemplo.example",
              url: "https://maps.google.com/maps?cid=998877",
              category: "Pet shop",
              additional_categories: ["Banho e tosa"],
              place_id: "ChIJexemplo",
              cid: "998877",
              is_claimed: true,
              rating: { value: 4.7, votes_count: 12 },
            },
          ],
        },
      ],
    },
  ],
};

describe("identity card", () => {
  it("builds the card with what the person typed", () => {
    const card = manualIdentity({
      nome: "Pet Shop Exemplo",
      cidade: "Foz do Iguaçu",
      linkMaps: null,
      mapsHint: null,
    });
    assert.equal(card.nome, "Pet Shop Exemplo");
    assert.equal(card.origem, "manual");
    assert.equal(card.reivindicado, null);
  });

  it("fills the card with the DataForSEO item", () => {
    const base = manualIdentity({ nome: "rascunho", cidade: "Foz do Iguaçu", linkMaps: null, mapsHint: null });
    const card = identityFromDataForSeo(body, base);
    assert.equal(card.nome, "Pet Shop Exemplo");
    assert.equal(card.categoria, "Pet shop");
    assert.deepEqual(card.categoriasAdicionais, ["Banho e tosa"]);
    assert.equal(card.placeId, "ChIJexemplo");
    assert.equal(card.notaCentesimos, 470);
    assert.equal(card.totalAvaliacoes, 12);
    assert.equal(card.reivindicado, true);
    assert.equal(card.origem, "dataforseo");
    assert.equal(card.site, "petshopexemplo.example");
  });

  it("keeps the CID from the link when the lookup returns another one", () => {
    const base = manualIdentity({
      nome: "Pet Shop Exemplo",
      cidade: null,
      linkMaps: "https://maps.google.com/maps?cid=4242",
      mapsHint: { cid: "4242", placeId: null, name: null, latitude: null, longitude: null },
    });
    const card = identityFromDataForSeo(body, base);
    assert.equal(card.cid, "4242");
  });

  it("does not treat the Maps link as a site", () => {
    const base = manualIdentity({ nome: "Pet Shop Exemplo", cidade: null, linkMaps: null, mapsHint: null });
    const card = identityFromDataForSeo(
      {
        tasks: [
          {
            result: [
              {
                items: [{ title: "Pet Shop Exemplo", url: "https://maps.google.com/maps?cid=1" }],
              },
            ],
          },
        ],
      },
      base,
    );
    assert.equal(card.site, null);
    assert.equal(card.linkMaps, "https://maps.google.com/maps?cid=1");
  });

  it("never stores the business website as the Maps link", () => {
    const base = manualIdentity({ nome: "Padaria", cidade: "São Paulo", linkMaps: null, mapsHint: null });
    const body = (item: Record<string, unknown>) => ({ tasks: [{ result: [{ items: [{ title: "Padaria Bela", ...item }] }] }] });
    const withPoint = identityFromDataForSeo(body({ url: "https://padaria.example/", domain: "padaria.example", latitude: -23.5561273, longitude: -46.6601218, place_id: "ChIJabc" }), base);
    assert.equal(withPoint.linkMaps, "https://www.google.com/maps/search/Padaria%20Bela/@-23.5561273,-46.6601218,17z");
    assert.equal(withPoint.site, "padaria.example");
    assert.deepEqual(coordinatesFromMapsLink(withPoint.linkMaps), { latitude: -23.5561273, longitude: -46.6601218 });
    assert.equal(identityFromDataForSeo(body({ url: "https://padaria.example/", place_id: "ChIJabc" }), base).linkMaps, "https://www.google.com/maps/search/?api=1&query=Padaria%20Bela&query_place_id=ChIJabc");
    assert.equal(identityFromDataForSeo(body({ url: "https://padaria.example/", cid: "42" }), base).linkMaps, "https://www.google.com/maps?cid=42");
    assert.equal(identityFromDataForSeo(body({ url: "https://padaria.example/" }), base).linkMaps, null);
    const pasted = { ...base, linkMaps: "https://maps.app.goo.gl/abc" };
    assert.equal(identityFromDataForSeo(body({ url: "https://padaria.example/", place_id: "ChIJabc" }), pasted).linkMaps, "https://maps.app.goo.gl/abc");
  });
});
