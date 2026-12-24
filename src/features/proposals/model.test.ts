import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeBrand } from "@/features/reports/brand-base";
import type { Readings } from "@/features/pre-analysis/types";
import type { ProfileReadings } from "@/features/recommendations/model";

import { proposalTranslator } from "./copy";
import { findingsFromPreAnalysis, findingsFromReadings, firstSteps, readOffer, snapshotFromPreAnalysis, withoutOpenItems } from "./model";
import { proposalPdf, proposalSections } from "./pdf";

const PRE: Readings = {
  ficha: {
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

describe("proposal offer", () => {
  it("reads the agency's own plan and price as free text, one included item per line", () => {
    const read = readOffer({ planName: " Local growth ", price: "R$ 890", period: "per month", includes: "Weekly posts\n\nReplies to every review\n", notes: "Three-month minimum.", validUntil: "31/01/2027" });
    assert.deepEqual(read, { ok: true, offer: { planName: "Local growth", price: "R$ 890", period: "per month", includes: ["Weekly posts", "Replies to every review"], notes: "Three-month minimum.", validUntil: "31/01/2027" } });
    assert.deepEqual(readOffer({ price: "x".repeat(41) }), { ok: false, error: "price" });
    assert.deepEqual(readOffer({ includes: Array.from({ length: 13 }, (_, i) => `Item ${i}`) }), { ok: false, error: "includes_many" });
    assert.deepEqual(readOffer({}), { ok: true, offer: { planName: "", price: "", period: "", includes: [], notes: "", validUntil: "" } });
  });
});

describe("proposal findings", () => {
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

describe("proposal PDF", () => {
  const doc = {
    prospectName: "Padaria do Largo",
    findings: findingsFromReadings(READINGS, []),
    offer: { planName: "Plano Local", price: "R$ 890", period: "por mês", includes: ["Posts semanais"], notes: "", validUntil: "31/01/2027" },
    createdAt: new Date("2026-12-18T12:00:00Z"),
  };

  it("writes every section in each language with no missing key", () => {
    for (const language of ["en", "pt-BR", "es"] as const) {
      const sections = proposalSections(doc, proposalTranslator(language), language);
      assert.deepEqual(sections.map((s) => s.id), ["health", "grid", "reviews", "steps", "offer"]);
      assert.doesNotMatch(JSON.stringify(sections), /proposal\.|\{[a-z]+\}/, language);
    }
  });

  it("hides what to fix in each language and stores none of it", () => {
    const findings = withoutOpenItems(findingsFromReadings(READINGS, [{ title: "Reply today", detail: "Why.", screen: "posts" as const }]));
    assert.doesNotMatch(JSON.stringify(findings), /descricao|fotos|Reply today/);
    assert.equal(findings.reviews?.answeredPct, null);
    for (const language of ["en", "pt-BR", "es"] as const) {
      const sections = proposalSections({ ...doc, findings }, proposalTranslator(language), language);
      assert.deepEqual(sections.map((s) => s.id), ["health", "grid", "reviews", "offer"]);
      assert.deepEqual(sections[0].lines, [proposalTranslator(language)("itemsHidden")]);
      assert.doesNotMatch(JSON.stringify(sections), /proposal\.|itemsHidden/, language);
    }
  });

  it("carries the agency brand, the findings and the agency's own price", () => {
    const brand = { ...normalizeBrand({ name: "Agência Sol", color: "#ffd400", footer: "contato@sol.example" }, "Open Map SEO"), showProduct: false };
    const pdf = Buffer.from(proposalPdf(doc, brand, proposalTranslator("pt-BR"), "pt-BR")).toString("latin1");
    assert.match(pdf, /^%PDF-1\.4/);
    assert.match(pdf, /\(Ag\\352ncia Sol\)/);
    assert.match(pdf, /Sa\\372de 72\/100/);
    assert.match(pdf, /padaria campinas/);
    assert.match(pdf, /Pre\\347o: R\$ 890 por m\\352s/);
    assert.match(pdf, /contato@sol\.example/);
    assert.doesNotMatch(pdf, /Feito com Open Map SEO/);
    const credited = Buffer.from(proposalPdf(doc, { ...brand, showProduct: true }, proposalTranslator("pt-BR"), "pt-BR")).toString("latin1");
    assert.match(credited, /Feito com Open Map SEO/);
  });
});
