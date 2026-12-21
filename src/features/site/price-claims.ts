import { discounted, type Discount } from "@/features/billing/discount";
import { regularPrice, type PriceItem } from "@/features/gbp/prices";

type Translate = (key: string, values?: Record<string, string | number>) => string;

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

export function gridsLine(t: Translate, planCredits: number, discount: Discount | null): string {
  const grids = gridsPerMonth(planCredits, discount);
  return grids.launch === null
    ? t("gridsMonth", { count: grids.regular, size: CLAIM_GRID_SIDE })
    : t("gridsMonthLaunch", { count: grids.regular, launch: grids.launch, size: CLAIM_GRID_SIDE });
}
