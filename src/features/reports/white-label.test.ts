import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { brandForReport, validateBrand } from "@/features/agency/brand-model";
import { pdfDe } from "@/features/pre-analysis/pdf";
import { generate } from "@/features/pre-analysis/report";
import { SAMPLE_PLACE_ID } from "@/features/pre-analysis/fixtures";
import { requestOf } from "@/features/pre-analysis/request";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { clientBrandOf, emailSignature, normalizeBrand, type ReportBrand } from "./brand-base";
import { reportTranslator } from "./copy";
import { buildData } from "./monthly";
import { buildEmail } from "./report-email";
import type { ReportInput } from "./report-data";
import { reportPdf } from "./monthly-pdf";

const PRODUCT = /Open ?Map/i;
const SNAPSHOT: ReportBrand = normalizeBrand({ name: "Open Map SEO" }, "Open Map SEO");
const LIVE: ReportBrand = normalizeBrand({ name: "Pin Agency", color: "#7A1FA2", footer: "Pin Agency · pin.example" }, "Open Map SEO");

const INPUT: ReportInput = {
  periodo: "2026-11",
  agora: new Date("2026-12-05T12:00:00Z"),
  perfil: { name: "Padaria do Largo", city: "São Paulo", category: "Bakery", site: null, ratingHundredths: 470, reviewCount: 120 },
  readings: [{ readAt: new Date("2026-11-20T12:00:00Z"), score: 82, missing: 1, partial: 1 }],
  avaliacoes: null,
  postagens: null,
  grades: [{ keyword: "padaria", size: 3, nearAverage: 2.4, inTop3: 3, total: 9, readAt: new Date("2026-11-21T12:00:00Z") }],
};

function text(pdf: Uint8Array): string {
  return Buffer.from(pdf).toString("latin1");
}

describe("white label switch", () => {
  it("the brand form value reaches the saved brand, on and off", () => {
    const on = validateBrand({ nome: "Pin Agency", cor: "#7A1FA2", ocultarOpenMap: "on" });
    const off = validateBrand({ nome: "Pin Agency", cor: "#7A1FA2", ocultarOpenMap: null });
    assert.ok(on.ok && on.dados.ocultarOpenMap === true);
    assert.ok(off.ok && off.dados.ocultarOpenMap === false);
    assert.equal(brandForReport({ ...(on.ok ? on.dados : never()), logoUrl: null }, null).showOpenMap, false);
    assert.equal(brandForReport({ ...(off.ok ? off.dados : never()), logoUrl: null }, null).showOpenMap, true);
  });

  it("off: a report keeps the brand it was built with and shows the product line", () => {
    const brand = clientBrandOf(SNAPSHOT, LIVE, false);
    assert.equal(brand.name, "Open Map SEO");
    assert.equal(brand.showProduct, true);
    assert.equal(emailSignature(brand), undefined);
  });

  it("on: the agency brand replaces whatever the report was built with", () => {
    const brand = clientBrandOf(SNAPSHOT, LIVE, true);
    assert.equal(brand.name, "Pin Agency");
    assert.equal(brand.color, "#7A1FA2");
    assert.equal(brand.showProduct, false);
    assert.equal(emailSignature(brand), "Pin Agency");
    assert.doesNotMatch(JSON.stringify(brand), PRODUCT);
  });

  it("a surface with no stored brand uses the live one either way", () => {
    assert.deepEqual(clientBrandOf(null, LIVE, false), { ...LIVE, showProduct: true });
    assert.deepEqual(clientBrandOf(null, LIVE, true), { ...LIVE, showProduct: false });
  });
});

describe("white label on the monthly report PDF and email", () => {
  const data = buildData(INPUT);

  for (const language of ["en", "pt-BR", "es"] as const) {
    it(`${language}: the PDF carries the product line only while the switch is off`, () => {
      const t = reportTranslator(language);
      const shown = text(reportPdf(data, clientBrandOf(LIVE, LIVE, false), t, language));
      assert.match(shown, /\((Made with|Feito com|Hecho con) Open Map SEO\) Tj/);
      const hidden = text(reportPdf(data, clientBrandOf(SNAPSHOT, LIVE, true), t, language));
      assert.doesNotMatch(hidden, PRODUCT);
      assert.match(hidden, /Pin Agency/);
    });
  }

  it("the report text shows the top 3 share as a percentage next to the count", () => {
    const pdf = text(reportPdf(data, clientBrandOf(SNAPSHOT, LIVE, true), reportTranslator("en"), "en"));
    assert.match(pdf, /top 3 in 3 of 9 points \\\(33%\\\)/);
  });

  it("the email body names only the agency when the switch is on", () => {
    const brand = clientBrandOf(SNAPSHOT, LIVE, true);
    const email = buildEmail(data, brand, { pagina: "https://app.example/report/t", pdf: "https://app.example/report/t/pdf" }, reportTranslator("en"), "en");
    assert.doesNotMatch(email.html + email.subject, PRODUCT);
    assert.match(email.html, /Pin Agency/);
    assert.match(email.html, /\(33%\)/);
  });

  it("every language names the product in the line the switch hides", () => {
    for (const messages of [en, ptBR, es]) {
      assert.match(messages.clientReport.madeWith, /Open Map SEO/);
      assert.match(messages.app.gridShare.madeWith, /Open Map SEO/);
      assert.match(messages.app.brand.agency.hidePowered, /Open Map SEO/);
      assert.ok(messages.app.brand.agency.hidePoweredHint);
    }
  });
});

describe("white label on the pre-analysis PDF", () => {
  const request = requestOf({ placeId: SAMPLE_PLACE_ID, profundidade: "completa", esconderPendencias: false });
  const report = request.ok ? generate(request.pedido).report : never();

  it("without a brand it stays as it was, with no product name", () => {
    assert.doesNotMatch(text(pdfDe(report)), PRODUCT);
  });

  it("off: the agency name leads and the product line closes it", () => {
    const pdf = text(pdfDe(report, { name: "Pin Agency", footer: "Pin Agency · pin.example", credit: "Made with Open Map SEO" }));
    assert.ok(pdf.indexOf("(Pin Agency) Tj") > 0 && pdf.indexOf("(Pin Agency) Tj") < pdf.indexOf("pre-analysis) Tj"));
    assert.match(pdf, /\(Made with Open Map SEO\) Tj/);
  });

  it("on: the agency name and footer, and no product name", () => {
    const pdf = text(pdfDe(report, { name: "Pin Agency", footer: "Pin Agency · pin.example", credit: null }));
    assert.match(pdf, /\(Pin Agency\) Tj/);
    assert.match(pdf, /pin\.example/);
    assert.doesNotMatch(pdf, PRODUCT);
    assert.ok(pdf.startsWith("%PDF-1.4"));
  });
});

function never(): never {
  throw new Error("fixture did not validate");
}
