import { quote, type PriceItem } from "@/features/gbp/prices";

import { ENGINE_PRICE_ITEM, type MotorIa } from "./read";

export type PriceGroup = { item: PriceItem; quantity: number };

export function priceGroups(units: number, engines: readonly MotorIa[]): PriceGroup[] {
  if (units <= 0) return [];
  const counts = new Map<PriceItem, number>();
  for (const engine of engines) counts.set(ENGINE_PRICE_ITEM[engine], (counts.get(ENGINE_PRICE_ITEM[engine]) ?? 0) + units);
  return [...counts].map(([item, quantity]) => ({ item, quantity }));
}

export function groupsCost(groups: readonly PriceGroup[]): number {
  return groups.reduce((sum, group) => sum + quote(group.item, group.quantity), 0);
}
