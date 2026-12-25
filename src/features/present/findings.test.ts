import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { snapshotFromPreAnalysis } from "@/features/pre-analysis/snapshot";
import type { Readings } from "@/features/pre-analysis/types";
import type { ProfileReadings } from "@/features/recommendations/model";

import { presentTranslator } from "./copy";
import { findingsFromPreAnalysis, findingsFromReadings, firstSteps, withoutOpenItems } from "./findings";

const PRE: Readings = {
  listing: {
    nome: "Padaria do Largo",
    endereco: "Rua A, 10, Centro, Campinas - SP, 13010-000",
    telefone: "+55 19 3232-4545",
    site: null,
    categoria: "Bakery",
    reivindicado: true,
    descricao: null,
    servicos: [],
    atributos: ["Wi-Fi"],
    horario: [{ day: 1, bands: [{ opens: 420, closes: 1140 }] }],
    faqNoSite: false,
    nota: 4.2,
    totalAvaliacoes: 37,
    totalFotos: 3,
  },
  posts: [],
  avaliacoes: [
    { data: null, nota: 5, texto: "Great", respondida: true },
    { data: null, nota: 4, texto: "Good", respondida: false },
    { data: null, nota: 3, texto: null, respondida: false },
    { data: null, nota: 5, texto: null, respondida: false },
  ],
  concorrentes: [
    { posicao: 1, nome: "Pão Bom", categoria: "Bakery", nota: 4.7 },
    { posicao: 2, nome: "Padaria do Largo", categoria: "Bakery", nota: 4.2 },
    { posicao: 3, nome: "Casa do Pão", categoria: "Bakery", nota: 4.4 },
  ],
};

const READINGS: ProfileReadings = {
  profile: { name: "Padaria do Largo", category: "Bakery", city: "Campinas" },
  health: { score: 72, readAt: "2026-12-10T10:00:00.000Z", gaps: [{ item: "fotos", state: "parcial", pointsLost: 6 }, { item: "descricao", state: "falta", pointsLost: 12 }], photos: 4 },
  grids: [{ keyword: "padaria campinas", arp: 6.4, atrp: 9.1, solv: 22, readAt: "2026-12-12T10:00:00.000Z" }],
  reviews: { rating: 4.3, count: 128, last30Days: 2, answeredPct: 41, latestAt: null },
  posts: null,
  insights: null,
  competitors: { term: "padaria", yourRank: 5, top: [{ name: "Pão Bom", rank: 1, rating: 4.7, reviewCount: 640 }] },
};

describe("findings", () => {
  it("scores a pre-analysis with the same health rules and leaves the prospect out of its competitors", () => {
    const findings = findingsFromPreAnalysis(snapshotFromPreAnalysis(PRE), "ChIJ-example-largo", new Date("2026-12-15T10:00:00Z"));
    assert.equal(findings.source, "pre_analysis");
    assert.equal(findings.business.city, "Campinas");
    assert.ok(findings.health && findings.health.score > 0 && findings.health.score < 100);
    assert.ok(findings.health.gaps.some((g) => g.item === "descricao" && g.state === "falta"));
    assert.deepEqual(findings.reviews, { rating: 4.2, count: 37, answeredPct: 25 });
    assert.deepEqual(findings.competitors.map((c) => c.name), ["Pão Bom", "Casa do Pão"]);
  });

  it("uses the stored readings and the top 5 stored AI actions for a profile", () => {
    const actions = Array.from({ length: 7 }, (_, i) => ({ title: `Step ${i + 1}`, detail: "Why.", screen: "posts" as const }));
    const findings = findingsFromReadings(READINGS, actions);
    assert.deepEqual(findings.health?.gaps.map((g) => g.item), ["descricao", "fotos"]);
    assert.deepEqual(findings.grids, [{ keyword: "padaria campinas", arp: 6.4, solv: 22 }]);
    assert.deepEqual(findings.actions.map((a) => a.title), ["Step 1", "Step 2", "Step 3", "Step 4", "Step 5"]);
  });

  it("falls back to steps built from the gaps when there are no AI actions", () => {
    const steps = firstSteps(findingsFromReadings(READINGS, []));
    assert.deepEqual(steps.map((s) => s.key), ["fix.descricao", "fix.fotos", "reply", "grid", "reviews"]);
  });
});

describe("hiding what to fix", () => {
  it("keeps the score and stores none of the open items", () => {
    const findings = withoutOpenItems(findingsFromReadings(READINGS, [{ title: "Reply today", detail: "Why.", screen: "posts" as const }]));
    assert.equal(findings.health?.score, 72);
    assert.doesNotMatch(JSON.stringify(findings), /descricao|fotos|Reply today/);
    assert.equal(findings.reviews?.answeredPct, null);
    assert.deepEqual(findings.hidden, { openItems: true });
  });
});

describe("the texts of a presentation", () => {
  it("names every item, state and step in each language", () => {
    const steps = firstSteps(findingsFromReadings(READINGS, []));
    for (const language of ["en", "pt-BR", "es"] as const) {
      const t = presentTranslator(language);
      const texts = [...steps.map((step) => t(`steps.${step.key}`, step.values)), t("steps.posts"), t("items.fotos"), t("states.falta"), t("gridLine", { keyword: "padaria", arp: "6.4", solv: 22 }), t("madeWith")];
      assert.doesNotMatch(JSON.stringify(texts), /present\.|\{[a-z]+\}/, language);
    }
  });
});
