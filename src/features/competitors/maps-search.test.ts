import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAPS_SEARCH_ENDPOINT, mapsSearchRequest, placesFromMapsSearch, placesOfFinishedSearch } from "./maps-search";

describe("competitors Maps search on DataForSEO", () => {
  it("searches around the profile when its Maps link has coordinates", () => {
    const request = mapsSearchRequest({ term: "Barbearia", city: "São Paulo", center: { latitude: -23.5512, longitude: -46.6331 }, depth: 20 });
    assert.equal(request.endpoint, MAPS_SEARCH_ENDPOINT);
    assert.deepEqual(request.body, [{ keyword: "Barbearia", location_coordinate: "-23.5512000,-46.6331000,14z", language_code: "pt", depth: 20 }]);
  });

  it("falls back to the city in the keyword without coordinates", () => {
    const request = mapsSearchRequest({ term: "Barbearia", city: "São Paulo", center: null, depth: 20 });
    assert.deepEqual(request.body, [{ keyword: "Barbearia São Paulo", location_code: 2076, language_code: "pt", depth: 20 }]);
  });

  it("searches inside the city when its location code is known", () => {
    const request = mapsSearchRequest({ term: "Barbearia", city: "São Paulo", center: null, depth: 20, cityCode: 1001773 });
    assert.deepEqual(request.body, [{ keyword: "Barbearia São Paulo", location_code: 1001773, language_code: "pt", depth: 20 }]);
  });

  it("reads Maps results with rating, website and coordinates", () => {
    const body = {
      tasks: [
        {
          result: [
            {
              items: [
                { type: "maps_search", title: "Barbearia Centro", place_id: "ChIJ1", cid: "11", address: "Rua A, 1", phone: "+55 11 0000-0000", url: "https://centro.example", category: "Barber shop", rating: { value: 4.7, votes_count: 210 }, latitude: -23.55, longitude: -46.63 },
                { type: "maps_search", title: "Sem nota", cid: "22", url: "https://www.google.com/maps/place/x", rating: { value: 0, votes_count: 0 } },
                { type: "maps_paid_item", title: "Anúncio", place_id: "ChIJad" },
                { type: "maps_search", title: "", place_id: "ChIJ3" },
              ],
            },
          ],
        },
      ],
    };
    const places = placesFromMapsSearch(body);
    assert.equal(places.length, 2);
    assert.deepEqual(places[0], {
      placeId: "ChIJ1",
      nome: "Barbearia Centro",
      endereco: "Rua A, 1",
      nota: 4.7,
      totalAvaliacoes: 210,
      site: "https://centro.example",
      telefone: "+55 11 0000-0000",
      linkMaps: "https://www.google.com/maps/search/?api=1&query=Barbearia%20Centro&query_place_id=ChIJ1",
      categoria: "Barber shop",
      latitude: -23.55,
      longitude: -46.63,
    });
    assert.equal(places[1].placeId, "cid:22");
    assert.equal(places[1].nota, null);
    assert.equal(places[1].site, null);
    assert.equal(places[1].linkMaps, "https://www.google.com/maps?cid=22");
  });

  it("returns nothing for an empty or broken body", () => {
    assert.deepEqual(placesFromMapsSearch(null), []);
    assert.deepEqual(placesFromMapsSearch({ tasks: [{ result: null }] }), []);
  });

  it("tells a failed search from a search without places", () => {
    const body = (status: number) => ({ status_code: 20000, tasks: [{ status_code: status, result: null }] });
    assert.throws(() => placesOfFinishedSearch(body(50000)), /task 50000/);
    assert.deepEqual(placesOfFinishedSearch(body(40102)), []);
  });
});
