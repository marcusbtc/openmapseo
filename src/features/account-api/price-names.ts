import { REVERSAL_ITEMS, REVERSAL_MOVEMENT, topUpItemName } from "@/features/credits/movements";
import { PRICE_ITEMS, rateInForce, type PriceItem } from "@/features/gbp/prices";
import { PRICE_NAMES } from "@/platform/hosted/price-names";

export { PRICE_NAMES } from "@/platform/hosted/price-names";

export type PriceName = (typeof PRICE_NAMES)[PriceItem];

export const PRICE_NAME_LIST = PRICE_ITEMS.map((item) => PRICE_NAMES[item]) as [PriceName, ...PriceName[]];

const ANALYSIS_ITEMS: Record<string, string> = {
  "motor:avaliacoes": "reviewsAnalysis",
  "motor:postagens": "postsAnalysis",
  "motor:hotel": "hotelReviewsAnalysis",
  "motor:categorias-palavra": "categoriesAnalysis",
  "motor:categorias-perfil": "categoriesAnalysis",
};

const MOVEMENT_TYPES: Record<string, MovementType> = { gasto: "spend", reembolso: "refund", recarga: "top_up", ajuste: "adjustment", [REVERSAL_MOVEMENT]: "payment_reversal" };

export const MOVEMENT_TYPE_LIST = ["spend", "refund", "top_up", "adjustment", "payment_reversal", "other"] as const;
export type MovementType = (typeof MOVEMENT_TYPE_LIST)[number];

function isPriceItem(item: string): item is PriceItem {
  return Object.hasOwn(PRICE_NAMES, item);
}

export function movementItemName(type: string, item: string): string {
  if (isPriceItem(item)) return PRICE_NAMES[item];
  if (Object.hasOwn(ANALYSIS_ITEMS, item)) return ANALYSIS_ITEMS[item]!;
  if (type === "recarga") return topUpItemName(item);
  if (type === "ajuste") return "adjustment";
  if (type === REVERSAL_MOVEMENT && (REVERSAL_ITEMS as readonly string[]).includes(item)) return item;
  return "other";
}

export function movementTypeName(type: string): MovementType {
  return MOVEMENT_TYPES[type] ?? "other";
}

export function priceList(quote: (item: PriceItem, quantity: number) => number): Record<PriceName, number> {
  return Object.fromEntries(PRICE_ITEMS.map((item) => [PRICE_NAMES[item], quote(item, rateInForce(item).units)])) as Record<PriceName, number>;
}

export function priceUnitList(): Record<PriceName, number> {
  return Object.fromEntries(PRICE_ITEMS.map((item) => [PRICE_NAMES[item], rateInForce(item).units])) as Record<PriceName, number>;
}
