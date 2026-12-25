import { quote, type PriceItem } from "@/features/gbp/prices";

import type { Charge, Depth } from "./types";

export const DEPTH_PRICE_ITEM = { rapida: "preAnaliseRapida", completa: "preAnaliseCompleta" } as const satisfies Record<Depth, PriceItem>;

export function charge(depth: Depth): Charge {
  const creditos = quote(DEPTH_PRICE_ITEM[depth]);
  if (depth === "rapida") return { profundidade: "rapida", creditos, aumentoPendente: null };
  return { profundidade: "completa", creditos, aumentoPendente: { creditos: 6, charged: false } };
}

export function depthPrices(): Record<Depth, number> {
  return { rapida: quote(DEPTH_PRICE_ITEM.rapida), completa: quote(DEPTH_PRICE_ITEM.completa) };
}
