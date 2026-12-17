import { discountDate, type Discount } from "./discount";

type Translate = (key: string, values?: Record<string, string | number>) => string;

const HALF_PERCENT = 50;
const NUMBER_PLACEHOLDER = "{n}";

export function discountSentence(t: Translate, discount: Discount, locale: string): string {
  const date = discountDate(discount.until, locale);
  return discount.percent === HALF_PERCENT ? t("sentenceHalf", { date }) : t("sentencePercent", { percent: discount.percent, date });
}

export function regularNote(t: Translate, regular: number | string): string {
  return t("regular", { n: regular });
}

export function regularTemplate(t: Translate): string {
  return regularNote(t, NUMBER_PLACEHOLDER);
}

export function withRegular(t: Translate, text: string, price: number, regular: number): string {
  return price < regular ? `${text} (${regularNote(t, regular)})` : text;
}

export function gridNote(t: Translate, price: number, regular: number): string {
  return t("gridNote", { grid: price, regular: regularNote(t, regular) });
}

export function gridLine(t: Translate, price: number, regular: number): string {
  return t("gridLine", { grid: price, regular: regularNote(t, regular) });
}
