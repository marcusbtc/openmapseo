import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { receiptEmail, type ReceiptInput } from "./receipt";

const input: ReceiptInput = {
  locale: "en",
  name: "Ana",
  credits: 1250,
  cents: 2160,
  balance: 1600,
  paidAt: new Date("2026-12-16T15:04:00Z"),
  reference: "cs_test_123",
  link: "https://app.example.com/app",
};

describe("purchase receipt", () => {
  it("says what was bought, what was paid and the balance, in HTML and in text", () => {
    const mail = receiptEmail(input);
    assert.equal(mail.subject, "Receipt: 1,250 credits added");
    assert.equal(
      mail.text,
      [
        "Hi Ana.",
        "Your payment went through and the credits are in your account.",
        "Credits added: 1,250\nAmount paid: $21.60\nBalance now: 1,600 credits\nDate: December 16, 2026 at 3:04 PM UTC\nReference: cs_test_123",
        "Open the app: https://app.example.com/app",
      ].join("\n\n"),
    );
    assert.match(mail.html, /<p[^>]*>Credits added: 1,250<br>Amount paid: \$21\.60<br>/);
    assert.match(mail.html, /<a href="https:\/\/app\.example\.com\/app"[^>]*>Open the app<\/a>/);
  });

  it("follows the language of the purchase", () => {
    const portuguese = receiptEmail({ ...input, locale: "pt-BR" });
    assert.equal(portuguese.subject, "Recibo: 1.250 créditos adicionados");
    assert.match(portuguese.text, /Olá, Ana\./);
    assert.match(portuguese.text, /Valor pago: US\$\s21,60/);
    assert.match(portuguese.text, /Saldo agora: 1\.600 créditos/);
    const spanish = receiptEmail({ ...input, locale: "es" });
    assert.equal(spanish.subject, "Recibo: 1,250 créditos agregados");
    assert.match(spanish.text, /Hola, Ana\./);
    assert.match(spanish.text, /Monto pagado: USD\s21\.60/);
  });

  it("falls back to English for an unknown language and skips what it does not know", () => {
    const mail = receiptEmail({ ...input, locale: "fr", name: "", link: null });
    assert.equal(mail.subject, "Receipt: 1,250 credits added");
    assert.doesNotMatch(mail.text, /Hi /);
    assert.doesNotMatch(mail.text, /Open the app/);
  });

  it("escapes the account name in the HTML", () => {
    assert.match(receiptEmail({ ...input, name: "<b>Ana</b>" }).html, /Hi &lt;b&gt;Ana&lt;\/b&gt;\./);
  });
});
