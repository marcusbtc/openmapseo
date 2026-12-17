import { regularPrice, type PriceItem } from "@/features/gbp/prices";

export const PRICE_NOTE = "These are regular prices; a launch discount may lower them, and get_credits has the price in force.";

export function creditCount(count: number): string {
  return `${count} ${count === 1 ? "credit" : "credits"}`;
}

export function priceOf(item: PriceItem, quantity = 1): string {
  return creditCount(regularPrice(item, quantity));
}
