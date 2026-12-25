import type { LocationsFilter } from "./locations";

export function csvHref(f: LocationsFilter): string {
  const q = new URLSearchParams();
  if (f.q) q.set("q", f.q);
  if (f.state) q.set("estado", f.state);
  if (f.city) q.set("cidade", f.city);
  if (f.group) q.set("grupo", f.group);
  if (f.order !== "precisa") q.set("ordem", f.order);
  const s = q.toString();
  return s ? `/app/locations/csv?${s}` : "/app/locations/csv";
}
