import { count, type Count, type VisualState } from "@/ui/state/state";
import type { IdentityOrigin } from "@/features/gbp/identity";
import type { ProfileView } from "@/features/gbp/record";
import { auditProfile, type PublicProfile } from "@/features/health/health";

type FieldSource = "perfil" | "leitura";
type Field<T> = { value: T; source: FieldSource } | null;

export type FieldKey = "endereco" | "categoria" | "telefone" | "site" | "reivindicado" | "nota";

export type CardReading = { readAt: Date; rating: number; profile: PublicProfile };

export type Card = {
  name: string;
  city: string | null;
  favorite: boolean;
  source: IdentityOrigin;
  linkMaps: string | null;
  placeId: string | null;
  cid: string | null;
  address: string | null;
  connectedAt: Date;
  category: Field<{ principal: string; extras: string[] }>;
  phone: Field<string>;
  site: Field<string>;
  claimed: Field<boolean>;
  rating: Field<{ value: number; total: number }>;
  states: Record<FieldKey, VisualState>;
  count: Count;
  reading: null | {
    count: Count;
    readAt: Date;
    healthScore: number;
    photos: number;
    services: number;
    attributes: number;
    daysWithHours: number;
    descriptionLength: number;
    hasCover: boolean;
  };
};

const text = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);

function choose<T>(stored: T | null, read: T | null, latestReading: boolean): Field<T> {
  if (latestReading && read !== null) return { value: read, source: "leitura" };
  if (stored !== null) return { value: stored, source: "perfil" };
  if (read !== null) return { value: read, source: "leitura" };
  return null;
}

export function buildCard(profile: ProfileView, reading: CardReading | null): Card {
  const read = reading?.profile ?? null;
  const newest = reading !== null && reading.readAt.getTime() > profile.updatedAt.getTime();

  const storedPrimary = text(profile.categoria);
  const parsedPrimary = text(read?.primaryCategory);
  const extrasOf = (principal: string, list: readonly string[]) => [...new Set(list.map((c) => c.trim()).filter((c) => c && c !== principal))];
  const storedCategory = storedPrimary ? { principal: storedPrimary, extras: extrasOf(storedPrimary, profile.categoriasAdicionais) } : null;
  const readCategory = parsedPrimary && read ? { principal: parsedPrimary, extras: extrasOf(parsedPrimary, read.additionalCategories) } : null;

  const storedRating = profile.notaCentesimos === null ? null : { valor: profile.notaCentesimos / 100, total: profile.totalAvaliacoes ?? 0 };
  const parsedRating = read && read.googleRating !== null ? { valor: read.googleRating, total: read.reviewCount } : null;

  const category = choose(storedCategory, readCategory, newest);
  const phone = choose(text(profile.telefone), text(read?.phone), newest);
  const site = choose(text(profile.site), text(read?.site), newest);
  const claimed = choose(profile.reivindicado, read?.claimed ?? null, newest);
  const rating = choose(storedRating, parsedRating, newest);
  const address = text(profile.endereco);
  const parsed = profile.origem !== "manual" || reading !== null;
  const missing: VisualState = parsed ? "falta" : "desconhecido";
  const present = (c: unknown): VisualState => (c ? "ok" : missing);
  const states: Record<FieldKey, VisualState> = {
    endereco: present(address),
    categoria: present(category),
    telefone: present(phone),
    site: present(site),
    reivindicado: claimed ? (claimed.value ? "ok" : "falta") : "desconhecido",
    nota: rating ? "ok" : profile.origem === "google_empresa" && reading === null ? "desconhecido" : missing,
  };
  const audit = read ? auditProfile(read) : null;

  return {
    name: profile.nome,
    city: text(profile.cidade),
    favorite: profile.favorite,
    source: profile.origem,
    linkMaps: text(profile.linkMaps),
    placeId: text(profile.placeId),
    cid: text(profile.cid),
    address,
    connectedAt: profile.updatedAt,
    category,
    phone,
    site,
    claimed,
    rating,
    states,
    count: count(Object.values(states)),
    reading:
      reading && read && audit
        ? {
            count: count([...audit.items.map((i): VisualState => i.state), ...audit.noData.map((): VisualState => "desconhecido")]),
            readAt: reading.readAt,
            healthScore: reading.rating,
            photos: read.photoCount,
            services: read.services.filter((s) => s.trim()).length,
            attributes: read.attributes.filter((s) => s.trim()).length,
            daysWithHours: read.daysWithHours,
            descriptionLength: (read.description ?? "").trim().length,
            hasCover: read.hasCover,
          }
        : null,
  };
}
