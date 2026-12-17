import { readMapsLink, type MapsHint } from "@/features/gbp/maps";

export type IdentityOrigin = "manual" | "dataforseo" | "google_empresa";

export type ProfileIdentity = {
  nome: string;
  cidade: string | null;
  endereco: string | null;
  telefone: string | null;
  site: string | null;
  categoria: string | null;
  categoriasAdicionais: string[];
  placeId: string | null;
  cid: string | null;
  linkMaps: string | null;
  reivindicado: boolean | null;
  notaCentesimos: number | null;
  totalAvaliacoes: number | null;
  origem: IdentityOrigin;
};

export function manualIdentity(input: {
  nome: string;
  cidade: string | null;
  linkMaps: string | null;
  mapsHint: MapsHint | null;
}): ProfileIdentity {
  const name = input.nome.trim() || input.mapsHint?.name || "Unnamed profile";
  return {
    nome: name,
    cidade: input.cidade,
    endereco: null,
    telefone: null,
    site: null,
    categoria: null,
    categoriasAdicionais: [],
    placeId: input.mapsHint?.placeId ?? null,
    cid: input.mapsHint?.cid ?? null,
    linkMaps: input.linkMaps,
    reivindicado: null,
    notaCentesimos: null,
    totalAvaliacoes: null,
    origem: "manual",
  };
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function nonMapsSite(url: string | null): string | null {
  if (!url || readMapsLink(url)) return null;
  return url;
}

function coordinate(value: unknown, limit: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export function mapsLinkOf(item: Record<string, unknown>, name: string, known: string | null = null): string | null {
  const own = text(item.url);
  if (own && readMapsLink(own)) return own;
  const latitude = coordinate(item.latitude, 90);
  const longitude = coordinate(item.longitude, 180);
  if (latitude !== null && longitude !== null) return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${latitude},${longitude},17z`;
  if (known) return known;
  const placeId = text(item.place_id);
  if (placeId) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;
  const cid = text(item.cid);
  return cid ? `https://www.google.com/maps?cid=${encodeURIComponent(cid)}` : null;
}

function itemFromBody(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object") return null;
  const tasks = (body as { tasks?: unknown }).tasks;
  const task = Array.isArray(tasks) ? tasks[0] : null;
  const result = task && typeof task === "object" ? (task as { result?: unknown }).result : null;
  const first = Array.isArray(result) ? result[0] : null;
  if (!first || typeof first !== "object") return null;
  const items = (first as { items?: unknown }).items;
  const item = Array.isArray(items) ? items[0] : first;
  return item && typeof item === "object" ? (item as Record<string, unknown>) : null;
}

export function identityFromDataForSeo(body: unknown, base: ProfileIdentity): ProfileIdentity {
  const item = itemFromBody(body);
  if (!item) return base;
  const rating = item.rating && typeof item.rating === "object" ? (item.rating as { value?: unknown; votes_count?: unknown }) : null;
  const ratingValue = typeof rating?.value === "number" ? Math.round(rating.value * 100) : null;
  const votes = typeof rating?.votes_count === "number" ? Math.round(rating.votes_count) : null;
  const extras = Array.isArray(item.additional_categories)
    ? item.additional_categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    : base.categoriasAdicionais;
  return {
    ...base,
    nome: text(item.title) ?? base.nome,
    endereco: text(item.address) ?? base.endereco,
    telefone: text(item.phone) ?? base.telefone,
    site: text(item.domain) ?? nonMapsSite(text(item.url)) ?? base.site,
    categoria: text(item.category) ?? base.categoria,
    categoriasAdicionais: extras,
    placeId: base.placeId ?? text(item.place_id),
    cid: base.cid ?? text(item.cid),
    linkMaps: mapsLinkOf(item, text(item.title) ?? base.nome, base.linkMaps),
    reivindicado: typeof item.is_claimed === "boolean" ? item.is_claimed : base.reivindicado,
    notaCentesimos: ratingValue,
    totalAvaliacoes: votes,
    origem: "dataforseo",
  };
}
