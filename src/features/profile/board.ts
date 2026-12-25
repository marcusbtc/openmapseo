import type { Card } from "@/features/gbp/card";
import { auditProfile, type IdItem, type ItemState, type PlaceId, type PublicProfile } from "@/features/health/health";
import type { EditValues } from "@/features/profile-edit/model";
import type { GoogleListing, Period } from "@/platform/google-business/listing";
import { displayLines, type ServiceArea } from "@/platform/google-business/location-fields";
import type { ProfilePhoto } from "@/platform/google-business/media";

export type LiveFields = { values: EditValues; serviceArea: ServiceArea | null };
export type LiveGoogle = { listing: GoogleListing | null; fields: LiveFields | null; photos: ProfilePhoto[] | null };

export type Field<T> = { state: "desconhecido" | "falta"; value: null } | { state: "ok" | "parcial"; value: T };
export type Place = { address: string } | { areas: string[] };
export type OpeningHours = { week: Period[] } | { days: number };

export type Board = {
  name: string;
  rating: { value: number; total: number } | null;
  fields: {
    reivindicado: Field<true>;
    categoria: Field<string>;
    descricao: Field<string>;
    telefone: Field<string>;
    site: Field<string>;
    horario: Field<OpeningHours>;
    endereco: Field<Place>;
    capa: Field<true>;
    fotos: Field<number>;
    servicos: Field<string[]>;
    atributos: Field<string[]>;
  };
  gaps: IdItem[];
};

type Contact = Pick<PublicProfile, "name" | "claimed" | "primaryCategory" | "additionalCategories" | "phone" | "site"> & { place: Place | null; unread: IdItem[] };
type Listing = Pick<PublicProfile, "description" | "services"> & { hours: OpeningHours; suggested: number; unread: IdItem[] };

const NO_PLACE = "unknown" as PlaceId;
const COVER = "COVER";
const SAVED_CONTACT = ["categoria", "telefone", "site", "endereco"] as const;
const NO_LISTING: Listing = { description: null, hours: { days: 0 }, services: [], suggested: 0, unread: ["descricao", "horario", "servicos"] };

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

type LiveCategories = { primaryCategory?: { displayName?: unknown } | null; additionalCategories?: { displayName?: unknown }[] | null };

function googleContact({ values, serviceArea }: LiveFields, savedName: string): Contact {
  const { primaryCategory, additionalCategories } = (values.categories ?? {}) as LiveCategories;
  const [address] = displayLines("address", values.address);
  const areas = (serviceArea?.places ?? []).map((place) => place.placeName);
  return {
    name: text(values.title) ?? savedName,
    claimed: true,
    primaryCategory: text(primaryCategory?.displayName),
    additionalCategories: (additionalCategories ?? []).map((category) => text(category.displayName)).filter((label) => label !== null),
    phone: text((values.phone as { primaryPhone?: unknown } | null | undefined)?.primaryPhone),
    site: text(values.website),
    place: address ? { address } : areas.length ? { areas } : null,
    unread: [],
  };
}

function savedContact(card: Card): Contact {
  return {
    name: card.nome,
    claimed: card.reivindicado?.valor ?? null,
    primaryCategory: card.categoria?.valor.principal ?? null,
    additionalCategories: card.categoria?.valor.extras ?? [],
    phone: card.telefone?.valor ?? null,
    site: card.site?.valor ?? null,
    place: card.endereco ? { address: card.endereco } : null,
    unread: SAVED_CONTACT.filter((id) => card.states[id] === "desconhecido"),
  };
}

function listingOf(listing: GoogleListing | null, reading: PublicProfile | null): Listing {
  if (listing) return { description: text(listing.descricao), hours: { week: listing.horario }, services: listing.servicos.map((service) => service.nome), suggested: listing.estruturados, unread: [] };
  if (reading) return { description: text(reading.description), hours: { days: reading.daysWithHours }, services: present(reading.services), suggested: 0, unread: [] };
  return NO_LISTING;
}

function albumOf(photos: ProfilePhoto[] | null, reading: PublicProfile | null) {
  const unread: IdItem[] = photos || reading ? [] : ["capa", "fotos"];
  const own = photos ?? [];
  return { photoCount: Math.max(own.length, reading?.photoCount ?? 0), hasCover: own.some((photo) => photo.category === COVER) || Boolean(reading?.hasCover), unread };
}

function attributesOf(fields: LiveFields | null, reading: PublicProfile | null): { attributes: string[]; unread: IdItem[] } {
  if (fields && "attributes" in fields.values) return { attributes: attributeIds(fields.values.attributes), unread: [] };
  return { attributes: present(reading?.attributes ?? []), unread: reading ? [] : ["atributos"] };
}

function fieldOf<T>(state: ItemState | undefined, value: T | null): Field<T> {
  if (!state) return { state: "desconhecido", value: null };
  return state === "falta" || value === null ? { state: "falta", value: null } : { state, value };
}

export function buildBoard({ card, reading, live, labelsOf }: { card: Card; reading: PublicProfile | null; live: LiveGoogle; labelsOf: (attributes: string[]) => string[] }): Board {
  const contact = live.fields ? googleContact(live.fields, card.nome) : savedContact(card);
  const listing = listingOf(live.listing, reading);
  const album = albumOf(live.photos, reading);
  const amenities = attributesOf(live.fields, reading);
  const rating = card.nota && { value: card.nota.valor.valor, total: card.nota.valor.total };

  const unread = new Set([contact, listing, album, amenities].flatMap((source) => source.unread));
  const items = auditProfile({
    ...contact,
    ...album,
    ...amenities,
    placeId: NO_PLACE,
    fullAddress: contact.place !== null,
    description: listing.description,
    daysWithHours: "week" in listing.hours ? new Set(listing.hours.week.map((period) => period.dia)).size : listing.hours.days,
    googleRating: rating?.value ?? null,
    reviewCount: rating?.total ?? 0,
    services: [...listing.services, ...Array.from({ length: listing.suggested }, () => "suggested")],
  }).items.filter((item) => !unread.has(item.id));
  const states: Partial<Record<IdItem, ItemState>> = Object.fromEntries(items.map((item) => [item.id, item.estado]));

  return {
    name: contact.name,
    rating,
    fields: {
      reivindicado: fieldOf(states.reivindicado, true),
      categoria: fieldOf(states.categoria, contact.primaryCategory),
      descricao: fieldOf(states.descricao, listing.description),
      telefone: fieldOf(states.telefone, contact.phone),
      site: fieldOf(states.site, contact.site),
      horario: fieldOf(states.horario, listing.hours),
      endereco: fieldOf(states.endereco, contact.place),
      capa: fieldOf(states.capa, true),
      fotos: fieldOf(states.fotos, album.photoCount),
      servicos: fieldOf(states.servicos, listing.services),
      atributos: fieldOf(states.atributos, labelsOf(amenities.attributes)),
    },
    gaps: items.filter((item) => item.estado !== "ok").sort((a, b) => b.pointsLost - a.pointsLost).map((item) => item.id),
  };
}

export const isUnread = (field: Field<unknown>): boolean => field.state === "desconhecido";

export type GoogleLink = { kind: "on" } | { kind: "connect" | "renew"; oauth: boolean } | { kind: "link" } | { kind: "error"; code: string };

export type NextStep = { kind: "connect" | "renew"; oauth: boolean } | { kind: "link" | "read" | "done" } | { kind: "fix"; item: IdItem };

export function nextStep(board: Board, link: GoogleLink, canWrite: boolean): NextStep | null {
  if (!canWrite || link.kind === "error") return null;
  if (link.kind !== "on") return link;
  const [item] = board.gaps;
  if (item) return { kind: "fix", item };
  return { kind: Object.values(board.fields).some(isUnread) ? "read" : "done" };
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
