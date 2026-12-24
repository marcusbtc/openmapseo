import type { Card } from "@/features/gbp/card";
import { auditProfile, isPlaceId, type HealthItem, type IdItem, type PlaceId, type PublicProfile } from "@/features/health/health";
import type { EditValues } from "@/features/profile-edit/model";
import type { GoogleListing, Period } from "@/platform/google-business/listing";
import { displayLines, type ServiceArea } from "@/platform/google-business/location-fields";
import type { ProfilePhoto } from "@/platform/google-business/media";
import type { VisualState } from "@/ui/state/state";

export type LiveFields = { values: EditValues; serviceArea: ServiceArea | null };
export type LiveGoogle = { listing: GoogleListing | null; fields: LiveFields | null; photos: ProfilePhoto[] | null };

export type Board = {
  name: string;
  rating: { value: number; total: number } | null;
  claimed: boolean | null;
  phone: string | null;
  site: string | null;
  address: string | null;
  areas: string[];
  description: string | null;
  hours: Period[] | null;
  days: number | null;
  services: string[] | null;
  attributes: string[] | null;
  photoCount: number | null;
  hasCover: boolean | null;
  states: Record<IdItem, VisualState>;
  gaps: IdItem[];
};

const NO_PLACE = "unknown" as PlaceId;
const FROM_READING = ["capa", "fotos"] as const satisfies readonly IdItem[];
const FROM_LISTING = ["descricao", "horario", "servicos"] as const satisfies readonly IdItem[];
const COVER = "COVER";

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const present = (values: readonly string[]): string[] => values.map((value) => value.trim()).filter(Boolean);

function isSet(attribute: Record<string, unknown>): boolean {
  if (Array.isArray(attribute.values)) return attribute.values.some((value) => value !== false && value !== null && value !== "");
  if (Array.isArray(attribute.uriValues)) return attribute.uriValues.length > 0;
  const chosen = (attribute.repeatedEnumValue as { setValues?: unknown } | undefined)?.setValues;
  return Array.isArray(chosen) && chosen.length > 0;
}

export function attributeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((attribute) => attribute && typeof attribute === "object" && isSet(attribute)).map((attribute) => String(attribute.name ?? "").replace(/^.*attributes\//, "")).filter(Boolean);
}

type LiveCategories = { primaryCategory?: { displayName?: unknown } | null; additionalCategories?: { displayName?: unknown }[] } | null | undefined;

function liveContact(fields: LiveFields) {
  const { values, serviceArea } = fields;
  const categories = values.categories as LiveCategories;
  return {
    name: text(values.title),
    phone: text((values.phone as { primaryPhone?: unknown } | null | undefined)?.primaryPhone),
    site: text(values.website),
    address: displayLines("address", values.address)[0] ?? null,
    areas: (serviceArea?.places ?? []).map((place) => place.placeName),
    attributes: "attributes" in values ? attributeIds(values.attributes) : null,
    category: text(categories?.primaryCategory?.displayName),
    extras: (categories?.additionalCategories ?? []).map((category) => text(category.displayName)).filter((label) => label !== null),
  };
}

export function buildBoard({ card, reading, live }: { card: Card; reading: PublicProfile | null; live: LiveGoogle }): Board {
  const { listing, fields, photos } = live;
  const contact = fields ? liveContact(fields) : null;
  const phone = contact ? contact.phone : (card.telefone?.valor ?? null);
  const site = contact ? contact.site : (card.site?.valor ?? null);
  const address = contact ? contact.address : card.endereco;
  const areas = contact?.areas ?? [];
  const description = listing ? text(listing.descricao) : text(reading?.description);
  const hours = listing?.horario ?? null;
  const days = hours ? new Set(hours.map((period) => period.dia)).size : (reading?.daysWithHours ?? null);
  const services = listing ? listing.servicos.map((service) => service.nome) : reading ? present(reading.services) : null;
  const suggested = Array.from({ length: listing?.estruturados ?? 0 }, (_, index) => `suggested-${index}`);
  const attributes = contact?.attributes ?? (reading ? present(reading.attributes) : null);
  const ownPhotos = photos?.length ?? 0;
  const photoCount = reading || photos ? Math.max(reading?.photoCount ?? 0, ownPhotos) : null;
  const hasCover = photos?.some((photo) => photo.category === COVER) || (reading?.hasCover ?? (photos ? false : null));
  const claimed = contact ? true : (card.reivindicado?.valor ?? null);

  const seen: PublicProfile = {
    placeId: reading?.placeId ?? (card.placeId && isPlaceId(card.placeId) ? card.placeId : NO_PLACE),
    name: card.nome,
    claimed,
    primaryCategory: contact ? contact.category : (card.categoria?.valor.principal ?? null),
    additionalCategories: contact ? contact.extras : (card.categoria?.valor.extras ?? []),
    description,
    phone,
    site,
    daysWithHours: days ?? 0,
    fullAddress: address !== null || areas.length > 0,
    photoCount: photoCount ?? 0,
    hasCover: hasCover ?? false,
    googleRating: card.nota?.valor.valor ?? null,
    reviewCount: card.nota?.valor.total ?? 0,
    attributes: attributes ?? [],
    services: [...(services ?? []), ...suggested],
  };
  const items = new Map(auditProfile(seen).items.map((item) => [item.id, item]));
  const unread = new Set<IdItem>([
    ...(photoCount === null ? FROM_READING : []),
    ...(listing || reading ? [] : FROM_LISTING),
    ...(attributes === null ? ["atributos" as const] : []),
    ...(contact ? [] : (["telefone", "site", "endereco", "categoria"] as const).filter((id) => card.states[id] === "desconhecido")),
  ]);
  const stateOf = (id: IdItem): VisualState => (unread.has(id) ? "desconhecido" : (items.get(id)?.estado ?? "desconhecido"));
  const states: Record<IdItem, VisualState> = {
    reivindicado: stateOf("reivindicado"),
    categoria: stateOf("categoria"),
    descricao: stateOf("descricao"),
    telefone: stateOf("telefone"),
    site: stateOf("site"),
    horario: stateOf("horario"),
    endereco: stateOf("endereco"),
    capa: stateOf("capa"),
    fotos: stateOf("fotos"),
    servicos: stateOf("servicos"),
    atributos: stateOf("atributos"),
  };
  const gaps = [...items.values()]
    .filter((item: HealthItem) => states[item.id] === "falta" || states[item.id] === "parcial")
    .sort((a, b) => b.pointsLost - a.pointsLost)
    .map((item) => item.id);

  return {
    name: contact?.name ?? card.nome,
    rating: card.nota ? { value: card.nota.valor.valor, total: card.nota.valor.total } : null,
    claimed,
    phone,
    site,
    address,
    areas,
    description,
    hours,
    days,
    services,
    attributes,
    photoCount,
    hasCover,
    states,
    gaps,
  };
}

export type GoogleLink = { kind: "on" } | { kind: "connect" | "renew"; oauth: boolean } | { kind: "link" } | { kind: "error"; code: string };

export type NextStep = { kind: "connect" | "renew"; oauth: boolean } | { kind: "link" | "read" | "done" } | { kind: "fix"; item: IdItem };

export function nextStep(board: Board, link: GoogleLink, canWrite: boolean): NextStep | null {
  if (!canWrite) return null;
  if (link.kind === "connect" || link.kind === "renew") return { kind: link.kind, oauth: link.oauth };
  if (link.kind === "link") return { kind: "link" };
  if (link.kind === "error") return null;
  const [item] = board.gaps;
  if (item) return { kind: "fix", item };
  return Object.values(board.states).includes("desconhecido") ? { kind: "read" } : { kind: "done" };
}

export type WeekDay = { day: Period["dia"]; bars: { start: number; end: number }[]; periods: Period[] };

const HOUR_MINUTES = 60;
const DAY_MINUTES = 24 * HOUR_MINUTES;
const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * HOUR_MINUTES + minutes;
};

export function weekOf(hours: readonly Period[], days: readonly Period["dia"][]): WeekDay[] {
  const spans = hours.map((period) => {
    const start = minutesOf(period.abre);
    const closes = minutesOf(period.fecha);
    return { period, start, end: closes <= start ? DAY_MINUTES : closes };
  });
  const first = Math.floor(Math.min(...spans.map((span) => span.start), DAY_MINUTES) / HOUR_MINUTES) * HOUR_MINUTES;
  const last = Math.ceil(Math.max(...spans.map((span) => span.end), 0) / HOUR_MINUTES) * HOUR_MINUTES;
  const share = (minute: number) => ((minute - first) / Math.max(1, last - first)) * 100;
  return days.map((day) => {
    const own = spans.filter((span) => span.period.dia === day);
    return { day, periods: own.map((span) => span.period), bars: own.map((span) => ({ start: share(span.start), end: share(span.end) })) };
  });
}
