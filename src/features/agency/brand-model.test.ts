import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_COLOR, DEFAULT_NAME, validColor, absoluteLogo, brandForReport, validSite, validateBrand } from "./brand-model";

describe("agency brand (white-label)", () => {
  it("falls back to the account name and the default color when nothing was saved", () => {
    const m = brandForReport(null, "Agência Norte");
    assert.equal(m.nome, "Agência Norte");
    assert.equal(m.cor, DEFAULT_COLOR);
    assert.equal(m.logoUrl, null);
    assert.equal(m.showOpenMap, true);
    assert.equal(m.defaultValue, true);
    assert.equal(m.rodape, "Agência Norte");
    assert.equal(brandForReport(null, null).nome, DEFAULT_NAME);
  });

  it("uses the saved brand and builds the footer with the contact", () => {
    const m = brandForReport(
      { nome: "Pin Digital", logoUrl: "/api/uploads/marca/logo-1.webp", cor: "#FFD400", site: "https://pin.com.br", email: "oi@pin.com.br", telefone: "11 9999-0000", rodape: null, ocultarOpenMap: true },
      "Conta",
    );
    assert.equal(m.nome, "Pin Digital");
    assert.equal(m.rodape, "Pin Digital · pin.com.br · oi@pin.com.br · 11 9999-0000");
    assert.equal(m.showOpenMap, false);
    assert.equal(m.defaultValue, false);
    assert.notEqual(m.colorOnWhite, "#FFD400");
    assert.equal(m.textOnColor, "#111111");
  });

  it("validates color, site and email from the form", () => {
    assert.equal(validColor("#1f6feb"), "#1F6FEB");
    assert.equal(validColor("blue"), null);
    assert.equal(validSite("pin.com.br"), "https://pin.com.br");
    assert.equal(validSite("nada"), null);
    assert.equal(validSite(""), null);
    assert.deepEqual(validateBrand({ nome: "A", cor: "#000000" }), { ok: false, campo: "nome" });
    assert.deepEqual(validateBrand({ nome: "Pin", cor: "azul" }), { ok: false, campo: "cor" });
    assert.deepEqual(validateBrand({ nome: "Pin", cor: "#000000", site: "não é site" }), { ok: false, campo: "site" });
    assert.deepEqual(validateBrand({ nome: "Pin", cor: "#000000", email: "x@" }), { ok: false, campo: "email" });
    const ok = validateBrand({ nome: " Pin ", cor: "#00aa55", site: "", email: "OI@PIN.COM", ocultarOpenMap: "on" });
    assert.ok(ok.ok);
    if (ok.ok) {
      assert.equal(ok.dados.nome, "Pin");
      assert.equal(ok.dados.email, "oi@pin.com");
      assert.equal(ok.dados.site, null);
      assert.equal(ok.dados.ocultarOpenMap, true);
    }
  });

  it("turns the logo into a full address, https only", () => {
    assert.equal(absoluteLogo("/api/uploads/marca/logo-1.webp", "https://app.pin.com.br/"), "https://app.pin.com.br/api/uploads/marca/logo-1.webp");
    assert.equal(absoluteLogo("/api/uploads/marca/logo-1.webp", "http://localhost:3000"), null);
    assert.equal(absoluteLogo("//evil.example/x.png", "https://a.b"), null);
    assert.equal(absoluteLogo("https://cdn.example/l.png", ""), "https://cdn.example/l.png");
    assert.equal(absoluteLogo(null, "https://a.b"), null);
  });
});
