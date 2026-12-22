import { listPrice, quote, type PriceItem } from "@/features/gbp/prices";

import type { Charge, Depth } from "./types";

export const DEPTH_PRICE_ITEM: Record<Depth, PriceItem> = { rapida: "preAnaliseRapida", completa: "preAnaliseCompleta" };

export function charge(depth: Depth): Charge {
  const creditos = listPrice(DEPTH_PRICE_ITEM[depth]);
  if (depth === "rapida") return { profundidade: "rapida", creditos, aumentoPendente: null };
  return { profundidade: "completa", creditos, aumentoPendente: { creditos: 6, charged: false } };
}

export function depthPrices(): Record<Depth, number> {
  return { rapida: quote(DEPTH_PRICE_ITEM.rapida), completa: quote(DEPTH_PRICE_ITEM.completa) };
}

export function buttonLabel(depth: Depth): string {
  return `Generate PDF for ${charge(depth).creditos} credits`;
}
