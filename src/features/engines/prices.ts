import type { Target } from "@/features/extension/target";
import { quote } from "@/features/gbp/prices";

const ENGINES = ["avaliacoes", "postagens", "hotel", "categorias-palavra", "categorias-perfil"] as const;
export type Motor = (typeof ENGINES)[number];

const DEFAULT_REVIEWS_LIMIT = 1000;

export function ehMotor(value: unknown): value is Motor {
  return typeof value === "string" && (ENGINES as readonly string[]).includes(value);
}

export function reviewsLimit(target: Target): number {
  return target.limit ?? DEFAULT_REVIEWS_LIMIT;
}

export function engineCost(motor: Motor, target: Target): number {
  switch (motor) {
    case "avaliacoes":
      return quote("avaliacoesPor100", Math.ceil(reviewsLimit(target) / 100));
    case "postagens":
      return quote("posts");
    case "hotel":
      return quote("hotelAvaliacoes");
    case "categorias-palavra":
    case "categorias-perfil":
      return quote("categoriasPalavra");
  }
}

const coord = (n: number | null) => (n === null ? "" : n.toFixed(3));

export function targetKey(motor: Motor, target: Target): string {
  const place = target.placeId ? `place:${target.placeId}` : target.cid ? `cid:${target.cid}` : "";
  if (motor === "categorias-palavra") return `q:${(target.keyword ?? "").toLowerCase()}|${coord(target.latitude)},${coord(target.longitude)}`;
  if (motor === "avaliacoes") return `${place}|${reviewsLimit(target)}`;
  return place;
}

export function targetMatches(motor: Motor, target: Target | null): target is Target {
  if (!target) return false;
  const hasCoord = target.latitude !== null && target.longitude !== null;
  if (motor === "categorias-palavra") return Boolean(target.keyword) && hasCoord;
  if (motor === "hotel") return Boolean(target.name) && hasCoord;
  return Boolean(target.cid || target.placeId) && hasCoord;
}
