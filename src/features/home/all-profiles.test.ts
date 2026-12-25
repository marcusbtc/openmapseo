import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HealthItem, IdItem } from "@/features/health/health";

import { cardStep, CARDS_SHOWN, profilesOverview, type ProfileReadings } from "./all-profiles-model";
import type { KeywordMap } from "./dashboard-model";
import { profileState, type ProfileHealth } from "./model";

const map: KeywordMap = {
  keyword: "bakery",
  size: 3,
  spacing: 1_000,
  center: null,
  business: null,
  readings: [{ id: "reading", readAt: new Date("2026-12-20T12:00:00Z"), pins: [], top3Percent: 40, bands: { topo: 0, meio: 0, fundo: 0, fora: 0 } }],
};
const waiting = { count: 3, oldest: new Date("2026-12-19T12:00:00Z") };

function health(score: number, lost: Partial<Record<IdItem, number>> = {}): ProfileHealth {
  const items = Object.entries(lost).map(([id, pointsLost]) => ({ id, weight: 20, estado: pointsLost ? "falta" : "ok", pointsLost }) as HealthItem);
  return { nota: score, prontos: 0, total: items.length, lidaEm: new Date("2026-12-20T12:00:00Z"), items, groups: [] };
}

function readings(id: string, given: { health?: ProfileHealth | null; map?: KeywordMap | null; reviews?: typeof waiting | null } = {}): ProfileReadings {
  const profileHealth = given.health === undefined ? health(90) : given.health;
  return {
    profile: { id, nome: id, cidade: null, categoria: null, favorite: false, nota: null, avaliacoes: null, saude: profileHealth, state: profileState(profileHealth) },
    map: given.map === undefined ? map : given.map,
    reviews: given.reviews ?? null,
  };
}

describe("the next step of a profile", () => {
  it("goes from the reviews to the map, the health and the costliest gap", () => {
    assert.deepEqual(cardStep(readings("a", { reviews: waiting, map: null, health: null })), { kind: "reviews", count: 3 });
    assert.deepEqual(cardStep(readings("a", { map: null, health: null })), { kind: "map" });
    assert.deepEqual(cardStep(readings("a", { health: null })), { kind: "health" });
    assert.deepEqual(cardStep(readings("a", { health: health(75, { capa: 5, horario: 12, fotos: 0 }) })), { kind: "fix", item: "horario" });
  });

  it("is nothing when every field is ready", () => {
    assert.equal(cardStep(readings("a", { health: health(100, { capa: 0 }) })), null);
  });
});

describe("the list of every profile", () => {
  it("opens with the profiles that need you, then the unread ones, then the weakest health", () => {
    const overview = profilesOverview([
      readings("strong", { health: health(98) }),
      readings("fair", { health: health(70) }),
      readings("unread", { map: null }),
      readings("answered late", { health: health(95), reviews: waiting }),
      readings("weak", { health: health(30) }),
    ]);
    assert.deepEqual(overview.cards.map((card) => card.profile.id), ["weak", "answered late", "unread", "fair", "strong"]);
    assert.deepEqual(overview.cards.map((card) => card.needsYou), [true, true, false, false, false]);
    assert.deepEqual([overview.needing, overview.unread, overview.first], [2, 1, "weak"]);
  });

  it("keeps the most urgent cards of a long list and still counts them all", () => {
    const many = Array.from({ length: CARDS_SHOWN + 8 }, (_, index) => readings(`p${index}`, { health: health(index < CARDS_SHOWN + 7 ? 90 : 20) }));
    const overview = profilesOverview(many);
    assert.equal(overview.cards.length, CARDS_SHOWN);
    assert.equal(overview.total, CARDS_SHOWN + 8);
    assert.equal(overview.cards[0]?.profile.id, `p${CARDS_SHOWN + 7}`);
  });
});
