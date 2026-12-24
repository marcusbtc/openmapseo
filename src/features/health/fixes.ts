import type { HealthItem, IdItem } from "./health";

export const ITEM_ATTR: Record<IdItem, string> = { reivindicado: "claimed", categoria: "category", descricao: "description", telefone: "phone", site: "website", horario: "hours", endereco: "address", capa: "cover", fotos: "photos", servicos: "services", atributos: "attributes" };

export type FixPlace = { kind: "app"; href: string; labelKey: "openProfileEditor" | "openServices" } | { kind: "google"; href: string };

const GOOGLE: FixPlace = { kind: "google", href: "https://business.google.com/" };
const PROFILE: FixPlace = { kind: "app", href: "/app/profile", labelKey: "openProfileEditor" };

export const FIX_PLACE: Record<IdItem, FixPlace> = {
  reivindicado: GOOGLE,
  categoria: PROFILE,
  descricao: PROFILE,
  telefone: PROFILE,
  site: PROFILE,
  horario: GOOGLE,
  endereco: PROFILE,
  capa: GOOGLE,
  fotos: GOOGLE,
  servicos: { kind: "app", href: "/app/services", labelKey: "openServices" },
  atributos: PROFILE,
};

export function fixId(id: IdItem): string {
  return `fix-${ITEM_ATTR[id]}`;
}

export function openFixes(items: readonly HealthItem[]): HealthItem[] {
  return items.filter((item) => item.estado !== "ok").sort((a, b) => b.pointsLost - a.pointsLost || (a.estado === b.estado ? 0 : a.estado === "falta" ? -1 : 1));
}
