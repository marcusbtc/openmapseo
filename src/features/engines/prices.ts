import type { Target } from "@/features/extension/target";
import { quote, type PriceItem } from "@/features/gbp/prices";

const ENGINES = ["avaliacoes", "postagens", "hotel", "categorias-palavra", "categorias-perfil"] as const;
export type Engine = (typeof ENGINES)[number];

const DEFAULT_REVIEWS_LIMIT = 1000;

export function isEngine(value: unknown): value is Engine {
  return typeof value === "string" && (ENGINES as readonly string[]).includes(value);
}

export function reviewsLimit(target: Target): number {
  return target.limit ?? DEFAULT_REVIEWS_LIMIT;
}

const PRICE_ITEM: Record<Engine, PriceItem> = {
  avaliacoes: "avaliacoesPor100",
  postagens: "posts",
  hotel: "hotelAvaliacoes",
  "categorias-palavra": "categoriasPalavra",
  "categorias-perfil": "categoriasPalavra",
};

export function enginePurchase(engine: Engine, target: Target): { item: PriceItem; quantity: number } {
  return { item: PRICE_ITEM[engine], quantity: engine === "avaliacoes" ? Math.ceil(reviewsLimit(target) / 100) : 1 };
}

export function engineCost(engine: Engine, target: Target): number {
  const { item, quantity } = enginePurchase(engine, target);
  return quote(item, quantity);
}

const coord = (n: number | null) => (n === null ? "" : n.toFixed(3));

export function targetKey(engine: Engine, target: Target): string {
  const place = target.placeId ? `place:${target.placeId}` : target.cid ? `cid:${target.cid}` : "";
  if (engine === "categorias-palavra") return `q:${(target.keyword ?? "").toLowerCase()}|${coord(target.latitude)},${coord(target.longitude)}`;
  if (engine === "avaliacoes") return `${place}|${reviewsLimit(target)}`;
  return place;
}

export function targetMatches(engine: Engine, target: Target | null): target is Target {
  if (!target) return false;
  const hasCoord = target.latitude !== null && target.longitude !== null;
  if (engine === "categorias-palavra") return Boolean(target.keyword) && hasCoord;
  if (engine === "hotel") return Boolean(target.name) && hasCoord;
  return Boolean(target.cid || target.placeId) && hasCoord;
}
