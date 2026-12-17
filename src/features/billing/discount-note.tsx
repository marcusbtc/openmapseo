import { getLocale, getTranslations } from "next-intl/server";

import { activeDiscount } from "./discount";
import { discountSentence, gridNote } from "./discount-texts";
import { listPrice, regularPrice } from "@/features/gbp/prices";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export async function DiscountNote({ className }: { className: string }) {
  const discount = activeDiscount(new Date());
  if (!discount) return null;
  const [t, locale] = await Promise.all([getTranslations("discount"), getLocale()]);
  return (
    <p className={className} data-discount={discount.percent}>
      {discountSentence(t as unknown as Translate, discount, locale)}
    </p>
  );
}

const SAMPLE_GRID_POINTS = 7 * 7;

export async function GridDiscountNote({ className }: { className: string }) {
  const now = new Date();
  if (!activeDiscount(now)) return null;
  const t = await getTranslations("discount");
  return <p className={className}>{gridNote(t as unknown as Translate, listPrice("gradePonto", SAMPLE_GRID_POINTS, now), regularPrice("gradePonto", SAMPLE_GRID_POINTS))}</p>;
}

export async function discountNoteText(): Promise<string | null> {
  const discount = activeDiscount(new Date());
  if (!discount) return null;
  const [t, locale] = await Promise.all([getTranslations("discount"), getLocale()]);
  return discountSentence(t as unknown as Translate, discount, locale);
}
