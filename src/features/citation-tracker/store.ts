import "server-only";

import { randomBytes } from "node:crypto";

import { checkCitation, htmlText, type Citation, type NapBase } from "@/features/citations/check";
import { allDirectories } from "@/features/citations/directories";
import { businessCountry } from "@/features/citations/nap";
import { liveDeps as protectionDeps } from "@/features/profile-protection/deps";
import { guardedFetcher } from "@/features/site-crawl/fetcher";
import type { Fetcher } from "@/features/site-crawl/crawl";
import { db } from "@/platform/db/db";
import { hourLines } from "@/platform/google-business/location-fields";
import { toCsv } from "@/platform/csv";
import { limitExceeded } from "@/platform/rate-limit";

import { CUSTOM_MAX, isStatus, progressOf, readCustom, readUpdate, trackedDirectories, type CustomError, type Kit, type ListingStatus, type Progress, type UpdateError } from "./model";

export const RECHECKS_PER_HOUR = 30;
const RECHECK_WINDOW_MS = 3_600_000;

export type Recheck = { at: string; result: "consistent" | "divergent" | "incomplete" | "not_found" | "unreadable"; name: boolean | null; phone: "match" | "different" | "missing" | null; address: "match" | "missing" | null };

export type TrackerRow = {
  id: string;
  name: string;
  signupUrl: string;
  custom: boolean;
  status: ListingStatus;
  listingUrl: string | null;
  notes: string;
  updatedAt: Date | null;
  recheck: Recheck | null;
  napCheck: { state: "consistent" | "divergent" | "incomplete"; url: string } | null;
};

export type TrackerState = { profile: { id: string; name: string }; kit: Kit; rows: TrackerRow[]; progress: Progress; lastNapCheck: Date | null };

async function profileOf(accountId: string, profileId: string) {
  return db.googleProfile.findFirst({
    where: { accountId, active: true, id: profileId },
    select: { id: true, name: true, address: true, phone: true, city: true, site: true, category: true, categoriesJson: true, googleLocation: true },
  });
}

type Profile = NonNullable<Awaited<ReturnType<typeof profileOf>>>;

function categoriesOf(p: Profile): string[] {
  let extra: string[] = [];
  try {
    const raw = JSON.parse(p.categoriesJson) as unknown;
    extra = Array.isArray(raw) ? raw.map((c) => (typeof c === "string" ? c : typeof (c as { name?: unknown })?.name === "string" ? (c as { name: string }).name : "")).filter(Boolean) : [];
  } catch {
    extra = [];
  }
  return [...new Set([p.category, ...extra].filter((c): c is string => Boolean(c)))];
}

export type KitDeps = { google?: (accountId: string, location: string) => Promise<{ description: string | null; hours: string[]; categories: string[] } | null> };

async function googleKit(accountId: string, location: string) {
  const connection = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } });
  if (!connection?.validatedAt) return null;
  const live = await protectionDeps().google(accountId, location, (c) => c.read());
  const categories = live.values.categories as { primaryCategory?: { displayName?: unknown } | null; additionalCategories?: Array<{ displayName?: unknown }> } | null;
  return {
    description: typeof live.values.description === "string" ? live.values.description : null,
    hours: hourLines(live.values.hours).map((h) => `${h.day} ${h.opens}-${h.closes}`),
    categories: [categories?.primaryCategory?.displayName, ...(categories?.additionalCategories ?? []).map((c) => c.displayName)].filter((c): c is string => typeof c === "string" && c.length > 0),
  };
}

async function kitOf(accountId: string, p: Profile, deps: KitDeps): Promise<Kit> {
  const google = p.googleLocation ? await (deps.google ?? googleKit)(accountId, p.googleLocation).catch(() => null) : null;
  return {
    name: p.name,
    address: p.address,
    phone: p.phone,
    website: p.site,
    description: google?.description ?? null,
    categories: google?.categories.length ? google.categories : categoriesOf(p),
    hours: google?.hours ?? [],
  };
}

function readRecheck(json: string | null): Recheck | null {
  if (!json) return null;
  try {
    const r = JSON.parse(json) as Recheck;
    return r && typeof r.result === "string" ? r : null;
  } catch {
    return null;
  }
}

const NAP_STATE = { consistente: "consistent", divergente: "divergent", incompleta: "incomplete" } as const;

const unmarkedStatus = (found: Pick<Citation, "state"> | undefined): ListingStatus => (!found ? "todo" : found.state === "divergente" ? "needs_fix" : "live");

async function latestNapCheck(accountId: string, profileId: string): Promise<{ at: Date; citations: Citation[] } | null> {
  const row = await db.citationCheck.findFirst({ where: { accountId, profileId }, orderBy: { doneAt: "desc" } });
  if (!row) return null;
  try {
    const r = JSON.parse(row.resultJson) as { citations?: Citation[] };
    return { at: row.doneAt, citations: Array.isArray(r.citations) ? r.citations : [] };
  } catch {
    return null;
  }
}

export async function trackerState(accountId: string, profileId: string | null, deps: KitDeps = {}): Promise<TrackerState | null> {
  const p = profileId ? await profileOf(accountId, profileId) : null;
  if (!p) return null;
  const [listings, kit, nap] = await Promise.all([db.citationListing.findMany({ where: { accountId, profileId: p.id }, orderBy: { createdAt: "asc" } }), kitOf(accountId, p, deps), latestNapCheck(accountId, p.id)]);
  const country = businessCountry(p.phone, p.address);
  const used = listings.filter((l) => l.status !== "todo" || l.listingUrl || l.notes).map((l) => l.directory);
  const tracked = trackedDirectories(country, listings, used, allDirectories());
  const byId = new Map(listings.map((l) => [l.directory, l]));
  const rows: TrackerRow[] = tracked.map((d) => {
    const l = byId.get(d.id);
    const found = nap?.citations.find((c) => c.directory === d.id);
    return {
      id: d.id,
      name: d.name,
      signupUrl: d.signupUrl,
      custom: d.custom,
      status: l && isStatus(l.status) ? l.status : unmarkedStatus(found),
      listingUrl: l?.listingUrl ?? null,
      notes: l?.notes ?? "",
      updatedAt: l?.updatedAt ?? null,
      recheck: readRecheck(l?.checkJson ?? null),
      napCheck: found ? { state: NAP_STATE[found.state], url: found.url } : null,
    };
  });
  return { profile: { id: p.id, name: p.name }, kit, rows, progress: progressOf(rows.map((r) => r.status)), lastNapCheck: nap?.at ?? null };
}

export async function markedDirectories(accountId: string, profileId: string): Promise<Map<string, ListingStatus>> {
  const rows = await db.citationListing.findMany({ where: { accountId, profileId, status: { not: "todo" } }, select: { directory: true, status: true } });
  return new Map(rows.flatMap((row) => (isStatus(row.status) ? [[row.directory, row.status] as const] : [])));
}

export type UpdateResult = { ok: true; row: TrackerRow } | { ok: false; code: UpdateError | "no_profile" | "unknown_directory" };

async function knownDirectory(accountId: string, profileId: string, directory: string): Promise<boolean> {
  if (allDirectories().some((d) => d.id === directory)) return true;
  return Boolean(await db.citationListing.findFirst({ where: { accountId, profileId, directory, customName: { not: null } }, select: { id: true } }));
}

export async function updateListing(accountId: string, profileId: string, directory: string, raw: unknown): Promise<UpdateResult> {
  const p = await profileOf(accountId, profileId);
  if (!p) return { ok: false, code: "no_profile" };
  const read = readUpdate(raw);
  if (!read.ok) return { ok: false, code: read.error };
  if (!(await knownDirectory(accountId, p.id, directory))) return { ok: false, code: "unknown_directory" };
  const found = (await latestNapCheck(accountId, p.id))?.citations.find((c) => c.directory === directory);
  await db.citationListing.upsert({
    where: { accountId_profileId_directory: { accountId, profileId: p.id, directory } },
    create: { accountId, profileId: p.id, directory, status: read.update.status ?? unmarkedStatus(found), listingUrl: read.update.listingUrl ?? null, notes: read.update.notes ?? "" },
    update: { ...read.update },
  });
  const state = await trackerState(accountId, p.id, { google: async () => null });
  const row = state?.rows.find((r) => r.id === directory);
  return row ? { ok: true, row } : { ok: false, code: "unknown_directory" };
}

export async function addCustomDirectory(accountId: string, profileId: string, raw: unknown): Promise<{ ok: true; id: string } | { ok: false; code: CustomError | "no_profile" | "too_many" }> {
  const p = await profileOf(accountId, profileId);
  if (!p) return { ok: false, code: "no_profile" };
  const read = readCustom(raw);
  if (!read.ok) return { ok: false, code: read.error };
  const customs = await db.citationListing.findMany({ where: { accountId, profileId: p.id, customName: { not: null } }, select: { directory: true, customName: true } });
  const same = customs.find((c) => c.customName?.toLowerCase() === read.custom.name.toLowerCase());
  if (same) return { ok: true, id: same.directory };
  if (customs.length >= CUSTOM_MAX) return { ok: false, code: "too_many" };
  const id = `custom:${randomBytes(6).toString("hex")}`;
  await db.citationListing.create({ data: { accountId, profileId: p.id, directory: id, customName: read.custom.name, customUrl: read.custom.url } });
  return { ok: true, id };
}

export async function removeCustomDirectory(accountId: string, profileId: string, directory: string): Promise<boolean> {
  const p = await profileOf(accountId, profileId);
  if (!p || !directory.startsWith("custom:")) return false;
  const { count } = await db.citationListing.deleteMany({ where: { accountId, profileId: p.id, directory } });
  return count > 0;
}

export type RecheckDeps = { fetcher?: (url: string) => Fetcher };

export async function recheckListing(accountId: string, profileId: string, directory: string, deps: RecheckDeps = {}): Promise<{ ok: true; recheck: Recheck } | { ok: false; code: "no_profile" | "no_url" | "rate_limited" | "unknown_directory" }> {
  const p = await profileOf(accountId, profileId);
  if (!p) return { ok: false, code: "no_profile" };
  const row = await db.citationListing.findUnique({ where: { accountId_profileId_directory: { accountId, profileId: p.id, directory } } });
  if (!row) return { ok: false, code: (await knownDirectory(accountId, p.id, directory)) ? "no_url" : "unknown_directory" };
  if (!row.listingUrl) return { ok: false, code: "no_url" };
  if (limitExceeded("citation-recheck", accountId, RECHECKS_PER_HOUR, RECHECK_WINDOW_MS)) return { ok: false, code: "rate_limited" };
  const nap: NapBase = { name: p.name, address: p.address, phone: p.phone, city: p.city };
  const known = allDirectories().find((d) => d.id === directory);
  const host = new URL(row.listingUrl).hostname;
  const diretorio = known ?? { id: directory, nome: row.customName ?? host, dominios: [host], countries: [], cadastro: row.customUrl ?? row.listingUrl };
  let text: string | null = null;
  try {
    const page = await (deps.fetcher ?? guardedFetcher)(row.listingUrl)(row.listingUrl);
    text = page.status >= 200 && page.status < 300 && page.body ? htmlText(page.body).slice(0, 60_000) : null;
  } catch {
    text = null;
  }
  const at = new Date().toISOString();
  let recheck: Recheck;
  if (!text) recheck = { at, result: "unreadable", name: null, phone: null, address: null };
  else {
    const found = checkCitation(nap, { diretorio, result: { url: row.listingUrl, titulo: "", trecho: text.slice(0, 5000) } }, text);
    recheck = found
      ? { at, result: NAP_STATE[found.state], name: found.name, phone: found.phone === "confere" ? "match" : found.phone === "diferente" ? "different" : "missing", address: found.address === "confere" ? "match" : "missing" }
      : { at, result: "not_found", name: false, phone: null, address: null };
  }
  await db.citationListing.update({ where: { id: row.id }, data: { checkedAt: new Date(at), checkJson: JSON.stringify(recheck) } });
  return { ok: true, recheck };
}

export type TrackerCsvWords = { header: string[]; status: (s: ListingStatus) => string; recheck: (r: Recheck["result"]) => string };

export function trackerCsv(state: TrackerState, words: TrackerCsvWords): string {
  return toCsv(
    words.header,
    state.rows.map((r) => [r.name, words.status(r.status), r.listingUrl ?? "", r.signupUrl, r.recheck ? words.recheck(r.recheck.result) : "", r.recheck?.at.slice(0, 10) ?? "", r.notes]),
    { bom: true },
  );
}
