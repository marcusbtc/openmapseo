import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HealthItem } from "@/features/health/health";

import { aggregateHealth, buildWaits, profilesWaiting, ratingsByGroup, type HomeProfile } from "./model";

const item = (id: HealthItem["id"], pointsLost: number): HealthItem => ({ id, weight: 20, estado: pointsLost ? "falta" : "ok", pointsLost }) as HealthItem;

function profile(id: string, nome: string, items: HealthItem[] | null): HomeProfile {
  const rating = items ? 100 - items.reduce((sum, i) => sum + i.pointsLost, 0) : 0;
  return {
    id,
    nome,
    cidade: null,
    categoria: null,
    favorite: false,
    nota: null,
    avaliacoes: null,
    grade: null,
    estado: "atencao",
    saude: items && {
      nota: rating,
      prontos: items.filter((i) => i.pointsLost === 0).length,
      total: items.length,
      lidaEm: new Date("2026-12-20T12:00:00Z"),
      items,
      groups: ratingsByGroup(items),
    },
  };
}

describe("what waits on the home page", () => {
  it("says which profile each wait belongs to", () => {
    const waits = buildWaits({
      perfis: [profile("a", "Bakery", [item("horario", 12)]), profile("b", "Bakery", null)],
      comGoogle: true,
      saldo: 10,
      billing: true,
    });
    assert.deepEqual(waits.map((w) => [w.tipo, "profileId" in w ? w.profileId : null]), [["item", "a"], ["ler", "b"]]);
    assert.equal(profilesWaiting(waits), 2);
  });

  it("asks for credits on the purchase page only when credits are charged", () => {
    const input = { perfis: [], comGoogle: true, saldo: 0 };
    assert.deepEqual(buildWaits({ ...input, billing: true }).map((w) => w.href), ["/app/purchase"]);
    assert.deepEqual(buildWaits({ ...input, billing: false }), []);
  });

  it("counts no profile when only the account waits", () => {
    assert.equal(profilesWaiting(buildWaits({ perfis: [], comGoogle: false, saldo: 0, billing: true })), 0);
  });
});

describe("health across profiles", () => {
  it("names the fields that cost the most points in all of them", () => {
    const health = aggregateHealth([
      profile("a", "A", [item("capa", 20), item("horario", 15)]),
      profile("b", "B", [item("capa", 0), item("horario", 15)]),
    ]);
    assert.deepEqual(health?.worstItems, ["horario", "capa"]);
  });
});
