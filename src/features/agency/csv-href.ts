import type { LocationsFilter } from "./locations";

export function csvHref(f: LocationsFilter): string {
  const q = new URLSearchParams();
  if (f.q) q.set("q", f.q);
  if (f.estado) q.set("estado", f.estado);
  if (f.cidade) q.set("cidade", f.cidade);
  if (f.grupo) q.set("grupo", f.grupo);
  if (f.ordem !== "precisa") q.set("ordem", f.ordem);
  const s = q.toString();
  return s ? `/app/locations/csv?${s}` : "/app/locations/csv";
}
