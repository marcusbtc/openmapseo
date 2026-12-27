import { quote, type PriceItem } from "@/features/gbp/prices";

import type { Charge, Depth } from "./types";

export const DEPTH_PRICE_ITEM = { rapida: "preAnaliseRapida", completa: "preAnaliseCompleta" } as const satisfies Record<Depth, PriceItem>;

export function charge(depth: Depth): Charge {
  const credits = quote(DEPTH_PRICE_ITEM[depth]);
  if (depth === "rapida") return { depth: "rapida", credits, pendingIncrease: null };
  return { depth: "completa", credits, pendingIncrease: { credits: 6, charged: false } };
}

export function depthPrices(): Record<Depth, number> {
  return { rapida: quote(DEPTH_PRICE_ITEM.rapida), completa: quote(DEPTH_PRICE_ITEM.completa) };
}
