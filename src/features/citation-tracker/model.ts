import { countryDirectories, type Country, type Directory } from "@/features/citations/directories";

export const LISTING_STATUSES = ["todo", "submitted", "live", "needs_fix"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const NOTES_MAX = 2000;
export const URL_MAX = 500;
export const CUSTOM_NAME_MAX = 60;
export const CUSTOM_MAX = 30;

export type ListingUpdate = { status?: ListingStatus; listingUrl?: string | null; notes?: string };
export type UpdateError = "status" | "url" | "notes" | "nothing";

export type CustomDirectory = { name: string; url: string };
export type CustomError = "name" | "url";

export function isStatus(v: unknown): v is ListingStatus {
  return typeof v === "string" && (LISTING_STATUSES as readonly string[]).includes(v);
}

export function webAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t || t.length > URL_MAX || /\s/.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function readUpdate(raw: unknown): { ok: true; update: ListingUpdate } | { ok: false; error: UpdateError } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const update: ListingUpdate = {};
  if (r.status !== undefined) {
    if (!isStatus(r.status)) return { ok: false, error: "status" };
    update.status = r.status;
  }
  if (r.listingUrl !== undefined) {
    if (r.listingUrl === null || r.listingUrl === "") update.listingUrl = null;
    else {
      const url = webAddress(r.listingUrl);
      if (!url) return { ok: false, error: "url" };
      update.listingUrl = url;
    }
  }
  if (r.notes !== undefined) {
    if (typeof r.notes !== "string" || r.notes.length > NOTES_MAX) return { ok: false, error: "notes" };
    update.notes = r.notes.replace(/\r\n/g, "\n").trim();
  }
  if (!Object.keys(update).length) return { ok: false, error: "nothing" };
  return { ok: true, update };
}

export function readCustom(raw: unknown): { ok: true; custom: CustomDirectory } | { ok: false; error: CustomError } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const name = typeof r.name === "string" ? r.name.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > CUSTOM_NAME_MAX) return { ok: false, error: "name" };
  const url = webAddress(r.url);
  if (!url) return { ok: false, error: "url" };
  return { ok: true, custom: { name, url } };
}

export type TrackedDirectory = { id: string; name: string; signupUrl: string; custom: boolean };

export function trackedDirectories(country: Country, customs: ReadonlyArray<{ directory: string; customName: string | null; customUrl: string | null }>, used: readonly string[], all: readonly Directory[] = []): TrackedDirectory[] {
  const own = countryDirectories(country).map((d) => ({ id: d.id, name: d.nome, signupUrl: d.cadastro, custom: false }));
  const others = all.filter((d) => used.includes(d.id) && !own.some((o) => o.id === d.id)).map((d) => ({ id: d.id, name: d.nome, signupUrl: d.cadastro, custom: false }));
  const extra = customs.filter((c) => c.directory.startsWith("custom:") && c.customName && c.customUrl).map((c) => ({ id: c.directory, name: c.customName!, signupUrl: c.customUrl!, custom: true }));
  return [...own, ...others, ...extra];
}

export type Progress = { total: number; live: number; submitted: number; needsFix: number; todo: number; percent: number };

export function progressOf(statuses: readonly ListingStatus[]): Progress {
  const count = (s: ListingStatus) => statuses.filter((x) => x === s).length;
  const total = statuses.length;
  const live = count("live");
  return { total, live, submitted: count("submitted"), needsFix: count("needs_fix"), todo: count("todo"), percent: total ? Math.round((live / total) * 100) : 0 };
}

export type Kit = { name: string; address: string | null; phone: string | null; website: string | null; description: string | null; categories: string[]; hours: string[] };

export function kitText(kit: Kit, labels: { name: string; address: string; phone: string; website: string; categories: string; hours: string; description: string }): string {
  return [
    `${labels.name}: ${kit.name}`,
    kit.address ? `${labels.address}: ${kit.address}` : null,
    kit.phone ? `${labels.phone}: ${kit.phone}` : null,
    kit.website ? `${labels.website}: ${kit.website}` : null,
    kit.categories.length ? `${labels.categories}: ${kit.categories.join(", ")}` : null,
    kit.hours.length ? `${labels.hours}:\n${kit.hours.join("\n")}` : null,
    kit.description ? `${labels.description}:\n${kit.description}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}
