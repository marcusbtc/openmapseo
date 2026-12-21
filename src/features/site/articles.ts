import { entryCents, entryPriceText, packPrice } from "@/features/billing/fee-text";
import { listPrice } from "@/features/gbp/prices";
import { automationDocValues } from "@/features/integrations/doc-values";
import type { Locale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { emailLink, LEGAL_UPDATED_AT, privacyContact, publicRepoUrl, REFUND_DAYS } from "./legal";
import { localizedCanonical, publicOrigin } from "./public";
import { POST_UPDATED_AT, type SlugDoc, type SlugPost } from "./slugs";

export type LegalPage = "privacy" | "terms";

export type ArticleText = { title: string; lede: string; body: string };

function docValues(slug: SlugDoc, locale: Locale): Record<string, string | number> | undefined {
  if (slug === "automation") return automationDocValues(locale, publicOrigin());
    if (slug === "looker-studio") return { origin: publicOrigin() };
  if (slug === "getting-started") return { from: entryPriceText(translator(locale, "site.plans"), locale) };
  return undefined;
}

export function docText(slug: SlugDoc, locale: Locale): ArticleText {
  const t = translator(locale, `site.docs.${slug}`);
  const repo = publicRepoUrl();
  if (slug === "self-host") return { title: t("title"), lede: t("lede"), body: repo ? t("body", { repo }) : t("bodySoon") };
  return { title: t("title"), lede: t("lede"), body: t("body", docValues(slug, locale)) };
}

export function postText(slug: SlugPost, locale: Locale): ArticleText {
  const t = translator(locale, `blog.posts.${slug}`);
  return { title: t("title"), lede: t("lede"), body: t("body", { keyword: listPrice("categoriasPalavra"), batch: listPrice("avaliacoesPor100") }) };
}

export function postJsonLd(slug: SlugPost, locale: Locale) {
  const { title, lede } = postText(slug, locale);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description: lede,
    url: localizedCanonical(`/blog/${slug}`, locale),
    inLanguage: locale,
    dateModified: POST_UPDATED_AT[slug],
  };
}

export function postUpdated(slug: SlugPost, locale: Locale): string {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(POST_UPDATED_AT[slug]));
  return translator(locale, "blog")("updated", { date });
}

export function legalText(page: LegalPage, locale: Locale): ArticleText & { updated: string } {
  const t = translator(locale, "site.legal");
  const date = new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "long" }).format(new Date(LEGAL_UPDATED_AT));
  const address = privacyContact();
  const email = address ? emailLink(address) : t("noEmail");
  const first = packPrice({ usdCents: entryCents() }, locale);
  const fee = first.percent > 0 ? t("terms.fee", { percent: first.percent, price: first.price, total: first.total }) : "";
  const feeRefund = first.percent > 0 ? t("terms.feeRefund", { percent: first.percent }) : "";
  return {
    title: t(`${page}.title`),
    lede: t(`${page}.lede`),
    updated: t(`${page}.updated`, { date }),
    body: t(`${page}.body`, { email, fee, feeRefund, days: REFUND_DAYS }),
  };
}
