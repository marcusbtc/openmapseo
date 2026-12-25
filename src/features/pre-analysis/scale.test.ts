import assert from "node:assert/strict";
import test from "node:test";

import { preAnalysisCopy, presentChecklist } from "./copy";
import { FIXTURE } from "./fixtures";
import { generateFromReadings } from "./report";
import { checklistOf, scoreLevel, scoreOf } from "./scale";
import { mapPointsOf, segmentOf, topOf } from "./segment";
import type { ItemAskId, Listing, PlaceId, Readings, Review } from "./types";

const REQUEST = { placeId: "ChIJpetshopdolago" as PlaceId, profundidade: "completa", esconderPendencias: false } as const;

function readings(listing: Partial<Listing> = {}, rest: Partial<Readings> = {}): Readings {
  const { listing: sample, posts, reviews, competitors, segment, readAt } = FIXTURE;
  return { listing: { ...sample, ...listing }, posts, avaliacoes: reviews, concorrentes: competitors, segment, readAt, ...rest };
}

function levelOf(id: ItemAskId, input: Readings) {
  return checklistOf(input).find((item) => item.id === id)?.level;
}

function reviews(total: number, answered: number, commented: number, rating = 5): Review[] {
  return Array.from({ length: total }, (_, index) => ({ data: null, nota: rating, texto: index < commented ? "Bom" : null, respondida: index < answered }));
}

function places(count: number) {
  return Array.from({ length: count }, (_, index) => ({ name: `Loja ${index + 1}`, rating: 4, reviewCount: (count - index) * 10, coordinate: null }));
}

test("each profile item is rated by its own limit", () => {
  const cases: Array<[ItemAskId, Partial<Listing>, string | undefined]> = [
    ["rating", { nota: 4 }, "good"],
    ["rating", { nota: 3.9 }, "fair"],
    ["rating", { nota: null }, "weak"],
    ["review-count", { totalAvaliacoes: 3 }, "good"],
    ["review-count", { totalAvaliacoes: 2 }, "fair"],
    ["review-count", { totalAvaliacoes: 0 }, "weak"],
    ["descricao", { descricao: "a".repeat(50) }, "good"],
    ["descricao", { descricao: "a".repeat(49) }, "fair"],
    ["descricao", { descricao: "  " }, "weak"],
    ["photos", { totalFotos: 2 }, "fair"],
    ["name", { nome: "a".repeat(98) }, "good"],
    ["name", { nome: "a".repeat(99) }, "fair"],
    ["phone", { telefone: null }, "weak"],
    ["claimed", { reivindicado: false }, "weak"],
  ];
  for (const [id, listing, level] of cases) assert.equal(levelOf(id, readings(listing)), level, `${id} ${JSON.stringify(listing).slice(0, 40)}`);
});

test("an item the source did not send is left out instead of being called missing", () => {
  const input = readings({ servicos: [], hasCover: undefined, hasLogo: undefined, site: null });
  const ids = checklistOf(input).map((item) => item.id);
  for (const id of ["servicos", "cover", "logo", "faq-no-site"] as const) assert.ok(!ids.includes(id), id);
  assert.ok(ids.includes("website"));
});

test("replies and comments are rated by their share of the reviews read", () => {
  assert.equal(levelOf("unanswered", readings({}, { avaliacoes: reviews(10, 9, 10) })), "good");
  assert.equal(levelOf("unanswered", readings({}, { avaliacoes: reviews(10, 7, 10) })), "fair");
  assert.equal(levelOf("unanswered", readings({}, { avaliacoes: reviews(41, 21, 41) })), "weak");
  assert.equal(levelOf("uncommented", readings({}, { avaliacoes: reviews(10, 10, 5) })), "good");
  assert.equal(levelOf("uncommented", readings({}, { avaliacoes: reviews(10, 10, 2) })), "weak");
  assert.equal(levelOf("unanswered", readings({}, { avaliacoes: [] })), undefined);
});

test("the recent average is compared with the overall one", () => {
  assert.equal(levelOf("review-trend", readings({ nota: 4.7 }, { avaliacoes: reviews(10, 0, 0, 5) })), "good");
  assert.equal(levelOf("review-trend", readings({ nota: 4.2 }, { avaliacoes: reviews(10, 0, 0, 4) })), "fair");
  assert.equal(levelOf("review-trend", readings({ nota: 4.7 }, { avaliacoes: reviews(10, 0, 0, 3) })), "weak");
  assert.equal(levelOf("review-trend", readings({ nota: 4.7 }, { avaliacoes: reviews(2, 0, 0, 3) })), undefined);
});

test("the latest post is dated from the moment of the reading", () => {
  const post = (data: string | null) => readings({}, { posts: [{ data, tipo: null, texto: null }] });
  assert.equal(levelOf("last-post", post("2026-10-21T12:00:00.000Z")), "good");
  assert.equal(levelOf("last-post", post("2026-10-20T12:00:00.000Z")), "fair");
  assert.equal(levelOf("last-post", post("2026-09-01T12:00:00.000Z")), "weak");
  assert.equal(levelOf("last-post", post(null)), undefined);
  assert.equal(levelOf("last-post", readings({}, { posts: [] })), "weak");
});

test("the segment compares the profile with the other businesses only", () => {
  const input = readings({ totalAvaliacoes: 55 }, { segment: { own: null, places: places(12) } });
  const segment = segmentOf(input);
  assert.ok(segment);
  assert.equal(segment.analysed, 12);
  assert.equal(segment.average, 65);
  assert.equal(segment.ownPosition, 8);
  assert.equal(topOf(segment).length, 10);
  assert.equal(levelOf("segment-average", input), "fair");
  assert.equal(levelOf("segment-top", input), "good");

  const last = segmentOf(readings({ totalAvaliacoes: 1 }, { segment: { own: null, places: places(30) } }));
  assert.ok(last);
  assert.deepEqual(topOf(last).at(-1), { position: 31, name: "Pet Shop do Lago", rating: 4.7, reviewCount: 1, own: true });
  assert.equal(segmentOf(readings({}, { segment: { own: null, places: [] } })), null);
});

test("the map needs the profile's own position and drops places far from the rest", () => {
  const own = { latitude: -25.5, longitude: -54.5 };
  const near = [1, 2, 3].map((step) => ({ name: `Perto ${step}`, rating: 4, reviewCount: 1, coordinate: { latitude: -25.5 + step / 1000, longitude: -54.5 } }));
  const far = { name: "Longe", rating: 4, reviewCount: 1, coordinate: { latitude: -20, longitude: -54.5 } };
  const names = mapPointsOf(readings({}, { segment: { own, places: [...near, far] } })).map((point) => point.name);
  assert.deepEqual(names, ["Perto 1", "Perto 2", "Perto 3", "Pet Shop do Lago"]);
  assert.deepEqual(mapPointsOf(readings({}, { segment: { own: null, places: near } })), []);
});

test("the score is the average of the items and has three bands", () => {
  const item = (level: "weak" | "fair" | "good") => ({ id: "name" as const, state: "pronto" as const, level, values: {} });
  assert.equal(scoreOf([]), 0);
  assert.equal(scoreOf([item("weak"), item("fair"), item("good")]), 50);
  assert.equal(scoreOf([item("good"), item("good"), item("fair")]), 83);
  assert.deepEqual([59, 60, 79, 80].map(scoreLevel), ["weak", "fair", "fair", "good"]);
});

test("every item has its texts in the three languages, at every level", () => {
  const inputs = [
    readings({ faqNoSite: true, atributos: ["has_wi_fi"] }, { avaliacoes: reviews(10, 10, 10) }),
    readings({ nome: "a".repeat(120), nota: null, totalAvaliacoes: 0, totalFotos: 0, descricao: null, horario: null, telefone: null, reivindicado: false, hasCover: false, hasLogo: false }, { posts: [], avaliacoes: reviews(10, 0, 0, 1) }),
    readings({ nota: 3.5, totalAvaliacoes: 1, totalFotos: 1, descricao: "Banho", site: null }, { avaliacoes: reviews(10, 8, 4, 3) }),
  ];
  for (const language of ["en", "pt-BR", "es"]) {
    const copy = preAnalysisCopy(language);
    const words = new Set(["weak", "fair", "good"].map((level) => copy.t(`report.level.${level}`)));
    assert.equal(words.size, 3);
    for (const input of inputs) {
      const { report } = generateFromReadings(REQUEST, input, undefined, copy);
      for (const item of presentChecklist(report, copy)) {
        for (const text of [item.label, item.why, item.detail]) {
          assert.ok(text.trim(), item.id);
          assert.doesNotMatch(text, /app\.pre|[{}#]|undefined|NaN/, `${language} ${item.id}`);
        }
      }
    }
  }
});
