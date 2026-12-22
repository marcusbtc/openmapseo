import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { createTranslator, type Messages } from "next-intl";

import { CHOSEN_PACK_COOKIE, CHOSEN_PACK_SECONDS } from "@/features/paywall/chosen-pack";

import { emailLink, privacyContact, PROJECT_REPO_URL, publicRepoUrl, REFUND_DAYS, sourceCodeUrl } from "./legal";
import { renderProse } from "./prose";
import { ProtectedEmail } from "./protected-email";

function com(name: string, value: string | undefined, body: () => void) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    body();
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}

describe("legal pages", () => {
  it("links the source code with https and falls back to the public repository", () => {
    com("SOURCE_CODE_URL", undefined, () => assert.equal(sourceCodeUrl(), PROJECT_REPO_URL));
    com("SOURCE_CODE_URL", "javascript:alert(1)", () => assert.equal(sourceCodeUrl(), PROJECT_REPO_URL));
    com("SOURCE_CODE_URL", " https://github.com/dono/repo ", () => assert.equal(sourceCodeUrl(), "https://github.com/dono/repo"));
    com("PUBLIC_REPO_URL", "https://example.com/fork", () => com("SOURCE_CODE_URL", undefined, () => assert.equal(sourceCodeUrl(), "https://example.com/fork")));
  });

  it("only accepts a valid contact email", () => {
    com("PRIVACY_EMAIL", "nada", () => assert.equal(privacyContact(), null));
    com("PRIVACY_EMAIL", "dpo@example.com", () => assert.equal(privacyContact(), "dpo@example.com"));
  });

  it("reads a public repository override only as an https address, else the project repository", () => {
    assert.equal(PROJECT_REPO_URL, "https://github.com/marcusbtc/openmapseo");
    com("PUBLIC_REPO_URL", undefined, () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    com("PUBLIC_REPO_URL", "", () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    com("PUBLIC_REPO_URL", "http://example.com/repo", () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    com("PUBLIC_REPO_URL", "https://example.com/a\"b", () => assert.equal(publicRepoUrl(), PROJECT_REPO_URL));
    com("PUBLIC_REPO_URL", " https://example.com/owner/repo/ ", () => assert.equal(publicRepoUrl(), "https://example.com/owner/repo"));
  });

  it("writes the contact address inside email_off so the CDN leaves the server HTML alone", () => {
    const html = renderToStaticMarkup(<ProtectedEmail address="contact@example.com" />);
    assert.equal(html, '<span data-email=""><!--email_off--><a href="mailto:contact@example.com">contact@example.com</a><!--/email_off--></span>');
    const prose = renderProse(`Write to ${emailLink("contact@example.com")}. Or read [the terms](/terms).`, { copy: "Copy", copied: "Copied" }).html;
    assert.equal(prose.split("contact@example.com").length - 1, 2);
    assert.match(prose, /<!--email_off--><a href="mailto:contact@example.com">contact@example.com<\/a><!--\/email_off-->/);
    assert.match(prose, /<a href="\/terms">the terms<\/a>/);
    assert.equal(renderToStaticMarkup(<ProtectedEmail address={'a"<b>@x.com'} />).includes("<b>"), false);
  });

  it("names the seller and the processors by role, and keeps the fee next to the payment terms", () => {
    for (const catalog of [en, pt, es]) {
      const { privacy, terms } = catalog.site.legal;
      assert.match(privacy.body, /Meridian AI Labs, LLC/);
      assert.match(terms.body, /Meridian AI Labs, LLC/);
      assert.match(terms.body, /2810 North Church Street STE 91728, Wilmington, DE 19802/);
      assert.match(terms.body, /Delaware/);
      for (const name of ["Google", "Stripe", "Anthropic"]) assert.match(privacy.body, new RegExp(name));
      assert.doesNotMatch(privacy.body, /WhatsApp/);
      assert.doesNotMatch(privacy.body, /DataForSEO/);
      assert.match(terms.body, /\{fee\}/);
      assert.match(terms.fee, /\{percent\}%/);
      assert.match(terms.fee, /\{total\}/);
      assert.doesNotMatch(`${privacy.body}${terms.body}`, /\/refund/);
    }
  });

  it("keeps the governing-law sentence exactly as it was", () => {
    assert.match(en.site.legal.terms.body, /\n\nQuestions: \{email\}\. Brazilian law applies\.$/);
    assert.match(pt.site.legal.terms.body, /\n\nDúvidas: \{email\}\. Vale a lei brasileira\.$/);
    assert.match(es.site.legal.terms.body, /\n\nDudas: \{email\}\. Rige la ley brasileña\.$/);
  });

  it("has a refunds and cancellation section with the window, the fee, the cancel path and chargebacks", () => {
    const headings = { en: "## Refunds and cancellation", "pt-BR": "## Reembolso e cancelamento", es: "## Reembolsos y cancelación" } as const;
    const manage = { en: "**Manage subscription**", "pt-BR": "**Gerenciar assinatura**", es: "**Administrar suscripción**" } as const;
    for (const [locale, catalog] of [["en", en], ["pt-BR", pt], ["es", es]] as const) {
      const body = catalog.site.legal.terms.body;
      const start = body.indexOf(headings[locale]);
      assert.ok(start > 0, locale);
      const section = body.slice(start, body.indexOf("\n## ", start + 4));
      assert.match(section, /\{days\}/);
      assert.match(section, /\{email\}/);
      assert.match(section, /\{feeRefund\}/);
      assert.ok(section.includes(manage[locale]), locale);
      assert.equal(catalog.offer.manage, manage[locale].replaceAll("*", ""));
      assert.match(section, /chargeback|contracargo/i);
      assert.match(catalog.site.legal.terms.feeRefund, /\{percent\}%/);
      assert.match(catalog.site.pricing.refundLine, /\{days\}/);
    }
  });

  it("renders the refund window and the fee refund from code", () => {
    const t = createTranslator({ locale: "en", messages: en as unknown as Messages, namespace: "site.legal" });
    const body = t("terms.body", { email: "contact@example.com", fee: "", feeRefund: t("terms.feeRefund", { percent: 8 }), days: REFUND_DAYS });
    assert.equal(REFUND_DAYS, 7);
    assert.match(body, /within 7 days of a payment by writing to contact@example\.com/);
    assert.match(body, /Credits already used are not refunded\. The 8% processing fee is refunded along with those credits\./);
    assert.match(body, /the account is frozen until the chargeback is resolved/);
  });

  it("names the network, hosting and address lookup processors, the transfer and the chosen-plan cookie", () => {
    assert.equal(CHOSEN_PACK_COOKIE, "oms_chosen_pack");
    assert.equal(CHOSEN_PACK_SECONDS, 24 * 60 * 60);
    const transfer = { en: "## International transfers", "pt-BR": "## Transferência internacional", es: "## Transferencias internacionales" } as const;
    const oneDay = { en: /for one day/, "pt-BR": /por um dia/, es: /por un día/ } as const;
    for (const [locale, catalog] of [["en", en], ["pt-BR", pt], ["es", es]] as const) {
      const body = catalog.site.legal.privacy.body;
      for (const name of ["Cloudflare", "Hostinger", "OpenStreetMap", "Nominatim"]) assert.match(body, new RegExp(`\\*\\*[^*]*${name}[^*]*:\\*\\*`), `${locale} ${name}`);
      assert.ok(body.includes(transfer[locale]), locale);
      assert.match(body, /United States|Estados Unidos/);
      assert.match(body.slice(body.indexOf("## Cookies")), oneDay[locale]);
      assert.doesNotMatch(body, /DataForSEO/);
    }
  });

  it("says what each AI service receives, and that webhook, Slack and Discord addresses get the alerts", () => {
    const words = {
      en: { post: /post draft/, themes: /review themes/, competitors: /competitors/, image: /image description/ },
      "pt-BR": { post: /rascunho de post/, themes: /temas das avaliações/, competitors: /concorrentes/, image: /descrição da imagem/ },
      es: { post: /borrador de publicación/, themes: /temas de las reseñas/, competitors: /competidores/, image: /descripción de la imagen/ },
    } as const;
    for (const [locale, catalog] of [["en", en], ["pt-BR", pt], ["es", es]] as const) {
      const body = catalog.site.legal.privacy.body;
      const line = (name: string) => body.split("\n").find((text) => text.startsWith(`- **${name}`)) ?? "";
      const anthropic = line("Anthropic");
      for (const key of ["post", "themes", "competitors"] as const) assert.match(anthropic, words[locale][key], `${locale} ${key}`);
      const gemini = line("Google (Gemini)");
      assert.match(gemini, words[locale].image, locale);
      assert.match(line("Webhooks"), /Slack/, locale);
      assert.match(line("Webhooks"), /Discord/, locale);
    }
  });
});
