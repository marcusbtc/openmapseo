import { discounted, type Discount } from "@/platform/selling/discount";

import { ENGINE_PRICE_ITEM, type MotorIa } from "./read";

export function engineRunCost(units: number, engines: readonly MotorIa[], price: Partial<Record<MotorIa, number>>, discount: Discount | null): number {
  if (units <= 0) return 0;
  const groups = new Map<string, number>();
  for (const engine of engines) groups.set(ENGINE_PRICE_ITEM[engine], (groups.get(ENGINE_PRICE_ITEM[engine]) ?? 0) + units * (price[engine] ?? 0));
  return [...groups.values()].reduce((sum, regular) => sum + discounted(regular, discount), 0);
}
