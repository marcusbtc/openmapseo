export type Discount = { percent: number; until: string };

type ActiveDiscount = (now?: Date) => Discount | null;

export const activeDiscount: ActiveDiscount = () => null;

export function discounted(credits: number, discount: Discount | null): number {
  if (!discount || credits <= 0) return credits;
  return Math.max(1, Math.ceil((credits * (100 - discount.percent)) / 100));
}
