const OFFER_KINDS = ["products", "services"] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];

export const DESCRIPTION_MAX = 1000;
const NAME_MAX = 140;
const PRICE_MAX = 60;
export const ITEMS_MAX = 200;

export type OfferItem = {
  id: string;
  name: string;
  description: string;
  price: string;
  photos: number;
  onGoogle: boolean;
  photo?: string;
};

export type Offers = Record<OfferKind, OfferItem[]>;

export type Input = { name: string; description: string; price: string };
export type InputError = "nome_vazio" | "nome_longo" | "descricao_longa" | "preco_longo";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const row = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const paragraph = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");
const characterCount = (s: string) => [...s].length;
const ID = /^[a-z0-9_-]{1,40}$/i;
const STORED_PHOTO = /^\/api\/uploads\/products\/[\w.-]+$/;

export function isOfferKind(v: unknown): v is OfferKind {
  return typeof v === "string" && (OFFER_KINDS as readonly string[]).includes(v);
}

export function readInput(raw: unknown): { ok: true; input: Input } | { ok: false; erro: InputError } {
  const e = obj(raw) ?? {};
  const name = row(e.name);
  const description = paragraph(e.description);
  const price = row(e.price);
  if (!name) return { ok: false, erro: "nome_vazio" };
  if (characterCount(name) > NAME_MAX) return { ok: false, erro: "nome_longo" };
  if (characterCount(description) > DESCRIPTION_MAX) return { ok: false, erro: "descricao_longa" };
  if (characterCount(price) > PRICE_MAX) return { ok: false, erro: "preco_longo" };
  return { ok: true, input: { name, description, price } };
}

export function itemOf(raw: unknown): OfferItem | null {
  const o = obj(raw);
  if (!o || typeof o.id !== "string" || !ID.test(o.id)) return null;
  const r = readInput(o);
  if (!r.ok) return null;
  const photos = typeof o.photos === "number" && Number.isInteger(o.photos) && o.photos >= 0 && o.photos <= 1000 ? o.photos : 0;
  const photo = typeof o.photo === "string" && STORED_PHOTO.test(o.photo) ? o.photo : null;
  return { id: o.id, ...r.input, photos, onGoogle: o.onGoogle === true, ...(photo ? { photo } : {}) };
}

function listOf(v: unknown): OfferItem[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > ITEMS_MAX) return null;
  const items: OfferItem[] = [];
  const seenItems = new Set<string>();
  for (const raw of v) {
    const item = itemOf(raw);
    if (!item || seenItems.has(item.id)) return null;
    seenItems.add(item.id);
    items.push(item);
  }
  return items;
}

export function offersOf(raw: unknown): Offers | null {
  const o = obj(raw);
  if (!o) return null;
  const products = listOf(o.products);
  const services = listOf(o.services);
  return products && services ? { products, services } : null;
}

export function saveItem(items: readonly OfferItem[], id: string | null, input: Input, newId: string): OfferItem[] | null {
  if (id === null) {
    if (items.length >= ITEMS_MAX) return null;
    return [...items, { id: newId, ...input, photos: 0, onGoogle: false }];
  }
  if (!items.some((i) => i.id === id)) return null;
  return items.map((i) => (i.id === id ? { ...i, ...input } : i));
}

export function removeItem(items: readonly OfferItem[], id: string): OfferItem[] | null {
  return items.some((i) => i.id === id) ? items.filter((i) => i.id !== id) : null;
}

export type OffersSummary = { listed: number; onGoogle: number; offGoogle: number; withoutDescription: number; withoutPhotos: number };

export function summarize(items: readonly OfferItem[]): OffersSummary {
  const onGoogle = items.filter((i) => i.onGoogle).length;
  return {
    listed: items.length,
    onGoogle,
    offGoogle: items.length - onGoogle,
    withoutDescription: items.filter((i) => !i.description).length,
    withoutPhotos: items.filter((i) => i.photos === 0).length,
  };
}

const withoutAccent = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function filter(items: readonly OfferItem[], search: string): OfferItem[] {
  const term = withoutAccent(search.trim());
  if (!term) return [...items];
  return items.filter((i) => withoutAccent(`${i.name} ${i.description}`).includes(term));
}

export function initials(name: string): string {
  const letters = [...name].filter((c) => /\p{L}|\p{N}/u.test(c));
  return letters.slice(0, 2).join("").toUpperCase() || "?";
}

export const SAMPLE_OFFERS: Offers = {
  products: [
    { id: "ex-racao", name: "Premium dog food 15 kg", description: "Grain free food for adult dogs, in stock every week", price: "₲ 540.000", photos: 4, onGoogle: true },
    { id: "ex-areia", name: "Cat litter 10 kg", description: "Clumping litter with low dust", price: "₲ 89.000", photos: 2, onGoogle: true },
    { id: "ex-brinquedos", name: "Toys and accessories", description: "Leashes, beds and chew toys for dogs and cats", price: "From ₲ 25.000", photos: 6, onGoogle: false },
  ],
  services: [
    { id: "ex-banho", name: "Bath and grooming", description: "Bath, cut and nails for dogs of every size. Book by WhatsApp", price: "From ₲ 120.000", photos: 12, onGoogle: true },
    { id: "ex-vacinas", name: "Vaccines (with partner vet)", description: "Yearly vaccines with our partner vet, Saturdays from 9 to 12", price: "From ₲ 150.000", photos: 0, onGoogle: false },
    { id: "ex-entrega", name: "Home delivery", description: "Delivery across Asunción, Luque and San Lorenzo", price: "Free over ₲ 300.000", photos: 0, onGoogle: true },
    { id: "ex-hotel", name: "Cat boarding", description: "", price: "₲ 80.000 a night", photos: 0, onGoogle: false },
  ],
};
