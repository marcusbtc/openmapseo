import { getLocale, getTranslations } from "next-intl/server";

import { PAY_AS_YOU_GO } from "./offer";
import { usd } from "./usd";
import { checkoutTotalCents, feeCents, feePercent } from "./stripe/fee";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type PackPrice = { price: string; percent: number; fee: string; total: string; totalCents: number };

export function packPrice(pack: { usdCents: number }, locale: string, percent: number = feePercent()): PackPrice {
  const totalCents = checkoutTotalCents(pack.usdCents, percent);
  return { price: usd(pack.usdCents, locale), percent, fee: usd(feeCents(pack.usdCents, percent), locale), total: usd(totalCents, locale), totalCents };
}

export function pricePerCredit(pack: { usdCents: number; credits: number }, locale: string): string {
  const dollars = pack.usdCents / 100 / pack.credits;
  return `US$\u00a0${dollars.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function entryCents(): number {
  return PAY_AS_YOU_GO.minUsd * 100;
}

export function entryPriceText(t: Translate, locale: string): string {
  const first = packPrice({ usdCents: entryCents() }, locale);
  return first.percent > 0 ? t("priceWithFee", { price: first.price, percent: first.percent }) : first.price;
}

export async function entryPrice(): Promise<string> {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("site.plans")]);
  return entryPriceText((key, values) => t(key, values), locale);
}
