import { discounted, type Discount } from "@/features/billing/discount";
import { regularPrice, type PriceItem } from "@/features/gbp/prices";

export const CLAIM_GRID_SIDE = 7;

const GRID_ITEM: PriceItem = "gradePonto";
const HEALTH_ITEM: PriceItem = "saude";

export type PriceClaim = { regular: number; launch: number | null };

function claim(item: PriceItem, quantity: number, discount: Discount | null): PriceClaim {
  const regular = regularPrice(item, quantity);
  const launch = discounted(regular, discount);
  return { regular, launch: launch < regular ? launch : null };
}

export function sampleGridPrice(discount: Discount | null, side = CLAIM_GRID_SIDE): PriceClaim {
  return claim(GRID_ITEM, side * side, discount);
}

export function healthPrice(discount: Discount | null): PriceClaim {
  return claim(HEALTH_ITEM, 1, discount);
}

export function gridsPerMonth(planCredits: number, discount: Discount | null, side = CLAIM_GRID_SIDE): PriceClaim {
  const grid = sampleGridPrice(discount, side);
  return { regular: Math.floor(planCredits / grid.regular), launch: grid.launch ? Math.floor(planCredits / grid.launch) : null };
}
