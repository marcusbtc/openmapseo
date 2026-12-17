import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CHECKLIST_MANUAL,
  healthCredits,
  SAMPLE_HISTORY,
  auditProfile,
  dailyProgress,
  askRows,
  buildScreen,
  sortItems,
  parseProfile,
  rawSampleProfile,
} from "./health";

function listing(partial: Record<string, unknown> = {}) {
  return {
    placeId: "ChIJexemploPetIguacu",
    name: "Pet Shop Iguaçu",
    claimed: true,
    primaryCategory: "Pet shop",
    additionalCategories: ["Banho e tosa"],
    description: "A".repeat(80),
    phone: "+55 45 99999-0000",
    site: "https://petshopiguacu.example",
    daysWithHours: 7,
    fullAddress: true,
    photoCount: 10,
    hasCover: true,
    googleRating: 4.6,
    reviewCount: 128,
    attributes: ["Estacionamento"],
    services: ["Banho", "Tosa", "Consulta"],
    ...partial,
  };
}

function profileOf(partial: Record<string, unknown> = {}) {
  const read = parseProfile(listing(partial));
  assert.equal(read.ok, true);
  if (!read.ok) throw new Error("ficha");
  return read.profile;
}

const ratingOf = (partial: Record<string, unknown> = {}) => auditProfile(profileOf(partial)).nota;

function item(partial: Record<string, unknown>, id: string) {
  const finding = auditProfile(profileOf(partial)).items.find((i) => i.id === id);
  assert.ok(finding, id);
  return finding;
}

describe("listing reading", () => {
  it("rejects an empty object and a blank place id", () => {
    assert.deepEqual(parseProfile({}), { ok: false, erro: "perfil_invalido" });
    assert.equal(parseProfile(listing({ placeId: "  " })).ok, false);
    assert.equal(parseProfile(listing({ placeId: "" })).ok, false);
  });

  it("rejects days with hours outside 0 to 7", () => {
    assert.equal(parseProfile(listing({ daysWithHours: 8 })).ok, false);
    assert.equal(parseProfile(listing({ daysWithHours: -1 })).ok, false);
  });
});

describe("listing score", () => {
  it("gives 100 when each automatic item is complete", () => {
    assert.equal(ratingOf(), 100);
  });

  it("gives 74 on the sample listing, and the last sample history point is that score", () => {
    const read = parseProfile(rawSampleProfile);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    const audit = auditProfile(read.profile);
    assert.equal(audit.nota, 74);
    assert.equal(SAMPLE_HISTORY.at(-1)?.nota, audit.nota);
    assert.equal(audit.items.filter((i) => i.estado === "falta").map((i) => i.id).join(","), "servicos,atributos");
    assert.equal(audit.items.filter((i) => i.estado === "parcial").map((i) => i.id).join(","), "descricao,fotos");
  });

  it("does not use the Google rating", () => {
    assert.equal(ratingOf({ googleRating: 1 }), ratingOf({ googleRating: 5 }));
    assert.equal(ratingOf({ googleRating: null }), 100);
  });

  it("treats a short description as partial and an empty description as missing", () => {
    assert.equal(item({ description: "Banho e tosa." }, "descricao").estado, "parcial");
    assert.equal(ratingOf({ description: "Banho e tosa." }), 95);
    assert.equal(item({ description: "A".repeat(79) }, "descricao").estado, "parcial");
    assert.equal(item({ description: "A".repeat(80) }, "descricao").estado, "ok");
    assert.equal(item({ description: "   " }, "descricao").estado, "falta");
    assert.equal(ratingOf({ description: null }), 90);
  });

  it("treats photos, services and attributes by the limits", () => {
    assert.equal(item({ photoCount: 0 }, "fotos").estado, "falta");
    assert.equal(item({ photoCount: 9 }, "fotos").estado, "parcial");
    assert.equal(item({ photoCount: 10 }, "fotos").estado, "ok");
    assert.equal(ratingOf({ photoCount: 4 }), 95);
    assert.equal(item({ services: [] }, "servicos").estado, "falta");
    assert.equal(item({ services: ["Banho", "Tosa"] }, "servicos").estado, "parcial");
    assert.equal(ratingOf({ services: ["Banho"] }), 96);
    assert.equal(item({ services: ["", "  ", "Banho"] }, "servicos").detalhe.valores?.n, 1);
    assert.equal(item({ attributes: [] }, "atributos").estado, "falta");
    assert.equal(ratingOf({ claimed: false }), 88);
  });

  it("hours: one closed day in the week does not lower the score", () => {
    assert.equal(item({ daysWithHours: 6 }, "horario").estado, "ok");
    assert.equal(item({ daysWithHours: 5 }, "horario").estado, "ok");
    assert.equal(ratingOf({ daysWithHours: 6 }), 100);
    assert.equal(item({ daysWithHours: 4 }, "horario").estado, "parcial");
    assert.equal(item({ daysWithHours: 1 }, "horario").estado, "parcial");
    assert.equal(item({ daysWithHours: 0 }, "horario").estado, "falta");
    assert.equal(item({ daysWithHours: 4 }, "horario").detalhe.valores?.n, 4);
  });

  it("unknown claimed leaves the score instead of counting as missing", () => {
    const unknownValue = auditProfile(profileOf({ claimed: null }));
    assert.equal(unknownValue.items.some((i) => i.id === "reivindicado"), false);
    assert.equal(unknownValue.nota, 100);
    const withoutDescription = auditProfile(profileOf({ claimed: null, description: null }));
    assert.equal(withoutDescription.nota, 89);
  });

  it("a primary category ok counts the extras without repeating the primary", () => {
    assert.equal(item({ additionalCategories: ["Pet shop", "Banho e tosa", " "] }, "categoria").detalhe.valores?.extras, 1);
    assert.equal(item({ primaryCategory: "  " }, "categoria").estado, "falta");
  });

  it("says how many points each item takes off, on the score scale", () => {
    const read = parseProfile(rawSampleProfile);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    const { items, nota } = auditProfile(read.profile);
    const lost = items.reduce((soma, i) => soma + i.pointsLost, 0);
    assert.ok(Math.abs(lost - (100 - nota)) <= 2, `${lost} perdidos para nota ${nota}`);
    assert.equal(items.find((i) => i.id === "reivindicado")?.pointsLost, 0);
    assert.equal(items.find((i) => i.id === "servicos")?.pointsLost, 8);
  });

  it("leaves the manual checklist out of the score", () => {
    const ids: readonly string[] = auditProfile(profileOf()).items.map((i) => i.id);
    for (const manual of CHECKLIST_MANUAL) assert.equal(ids.includes(manual), false);
  });
});

describe("screen", () => {
  it("charges the credit table price for the reading (3)", () => {
    assert.equal(healthCredits(), 3);
    const screen = buildScreen(profileOf(), [{ em: "2026-12-01", nota: 100 }], "leitura");
    assert.equal(screen.creditos, 3);
    assert.equal(screen.origem, "leitura");
  });

  it("sorts by what takes most off the score, missing before partial on a tie", () => {
    const read = parseProfile(rawSampleProfile);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    const screen = buildScreen(read.profile, SAMPLE_HISTORY, "exemplo");
    const losses = screen.items.map((i) => i.pointsLost);
    assert.deepEqual(losses, [...losses].sort((a, b) => b - a));
    assert.deepEqual(screen.items.slice(0, 4).map((i) => i.id), ["servicos", "atributos", "descricao", "fotos"]);
    assert.equal(screen.faltas, 2);
    assert.equal(screen.parciais, 2);
    assert.deepEqual(screen.biggestGains.map((g) => g.id), ["servicos", "atributos", "descricao"]);
  });

  it("with nothing missing, there are no biggest gains", () => {
    const screen = buildScreen(profileOf(), [{ em: "2026-12-01", nota: 100 }], "leitura");
    assert.deepEqual(screen.biggestGains, []);
  });

  it("sortItems is stable on a tie", () => {
    const base = auditProfile(profileOf()).items;
    assert.deepEqual(sortItems(base).map((i) => i.id), base.map((i) => i.id));
  });

  it("builds the Ask checklist with the manual FAQ, and without a reading does not invent a state", () => {
    const ask = askRows(auditProfile(profileOf({ services: [] })).items);
    assert.deepEqual(ask.map((l) => l.id), ["descricao", "servicos", "atributos", "horario", "faq-site"]);
    assert.equal(ask[1]?.origem === "nota" && ask[1].estado, "falta");
    assert.equal(ask[4]?.origem, "manual");
    const withoutHours = askRows(auditProfile(profileOf()).items.filter((i) => i.id !== "horario"));
    assert.equal(withoutHours[3]?.origem === "nota" && withoutHours[3].estado, "sem_leitura");
  });
});

describe("progress", () => {
  it("one point per day: readings on the same day become the last one", () => {
    const points = dailyProgress([
      { em: "2026-12-01T09:00:00.000Z", nota: 60 },
      { em: "2026-12-01T18:00:00.000Z", nota: 66 },
      { em: "2026-11-20T12:00:00.000Z", nota: 50 },
    ]);
    assert.deepEqual(points, [
      { em: "2026-11-20", nota: 50 },
      { em: "2026-12-01", nota: 66 },
    ]);
  });

  it("one reading gives a single point, without invented history", () => {
    assert.deepEqual(dailyProgress([{ em: "2026-12-01", nota: 74 }]), [{ em: "2026-12-01", nota: 74 }]);
    assert.deepEqual(dailyProgress([]), []);
  });
});
