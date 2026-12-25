import type { OfferItem } from "@/features/offers/model";

export type ProductGap = "photo" | "description";
export type ProductState = "published" | "ready" | "incomplete";
export type NextStep = "first" | "publish" | "photo" | "description" | "more";
export type ProductFilter = "all" | ProductState;

export type ProductsOverview = {
  total: number;
  published: number;
  ready: number;
  incomplete: number;
  withPhoto: number;
  withDescription: number;
  withPrice: number;
  queue: OfferItem[];
};

export function gapsOf(item: OfferItem): ProductGap[] {
  const gaps: ProductGap[] = [];
  if (!item.photo) gaps.push("photo");
  if (!item.description) gaps.push("description");
  return gaps;
}

export function stateOf(item: OfferItem): ProductState {
  if (item.onGoogle) return "published";
  return gapsOf(item).length ? "incomplete" : "ready";
}

export function stepFor(item: OfferItem | null): NextStep {
  if (!item) return "first";
  if (item.onGoogle) return "more";
  return gapsOf(item)[0] ?? "publish";
}

export function productsOverview(items: readonly OfferItem[]): ProductsOverview {
  const count = (keep: (item: OfferItem) => unknown) => items.filter(keep).length;
  const waiting = items.filter((item) => !item.onGoogle);
  return {
    total: items.length,
    published: count((item) => item.onGoogle),
    ready: count((item) => stateOf(item) === "ready"),
    incomplete: count((item) => stateOf(item) === "incomplete"),
    withPhoto: count((item) => item.photo),
    withDescription: count((item) => item.description),
    withPrice: count((item) => item.price),
    queue: waiting.sort((a, b) => gapsOf(a).length - gapsOf(b).length),
  };
}

export function photoFileName(name: string): string {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return `${plain.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "product"}.jpg`;
}
