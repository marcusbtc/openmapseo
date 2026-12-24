import type { Speed } from "@/features/site-audit/analyze";

import type { CrawledPage } from "./crawl";
import type { SchemaPlace } from "./page";

export const ISSUE_CODES = [
  "broken_page",
  "missing_title",
  "duplicate_title",
  "long_title",
  "missing_description",
  "duplicate_description",
  "missing_h1",
  "multiple_h1",
  "noindex",
  "canonical_offsite",
  "canonical_elsewhere",
  "hreflang_invalid",
  "mixed_content",
  "images_without_alt",
  "schema_invalid",
  "schema_missing",
  "schema_incomplete",
  "schema_name_mismatch",
  "schema_phone_mismatch",
  "schema_address_mismatch",
  "schema_geo_far",
  "schema_hours_mismatch",
  "nap_name_missing",
  "nap_phone_missing",
  "nap_address_missing",
  "nap_phone_other",
  "no_click_to_call",
  "no_map",
  "service_page_missing",
  "city_page_missing",
  "slow_home",
  "product_data_missing",
  "product_data_incomplete",
] as const;

export type IssueCode = (typeof ISSUE_CODES)[number];
export type Severity = "high" | "medium" | "low";

export type Issue = { code: IssueCode; severity: Severity; url: string | null; detail: string | null };

export type CrawlProfile = {
  name: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  hours: string[] | null;
  services: string[];
  cities: string[];
};

export type CrawlSummary = {
  score: number;
  pages: number;
  htmlPages: number;
  brokenPages: number;
  robotsBlocked: number;
  leftInQueue: number;
  stoppedEarly: boolean;
  issues: Issue[];
  speed: Speed | null;
};

export const SEVERITY: Record<IssueCode, Severity> = {
  broken_page: "high",
  missing_title: "high",
  duplicate_title: "medium",
  long_title: "low",
  missing_description: "medium",
  duplicate_description: "low",
  missing_h1: "medium",
  multiple_h1: "low",
  noindex: "medium",
  canonical_offsite: "high",
  canonical_elsewhere: "low",
  hreflang_invalid: "low",
  mixed_content: "medium",
  images_without_alt: "low",
  schema_invalid: "high",
  schema_missing: "high",
  schema_incomplete: "medium",
  schema_name_mismatch: "medium",
  schema_phone_mismatch: "high",
  schema_address_mismatch: "high",
  schema_geo_far: "medium",
  schema_hours_mismatch: "medium",
  nap_name_missing: "medium",
  nap_phone_missing: "high",
  nap_address_missing: "high",
  nap_phone_other: "medium",
  no_click_to_call: "medium",
  no_map: "low",
  service_page_missing: "low",
  city_page_missing: "low",
  slow_home: "medium",
  product_data_missing: "high",
  product_data_incomplete: "medium",
};

const WEIGHT: Record<Severity, number> = { high: 8, medium: 4, low: 1.5 };
const SITE_WIDE = new Set<IssueCode>(["schema_missing", "nap_name_missing", "nap_phone_missing", "nap_address_missing", "no_click_to_call", "no_map", "slow_home", "schema_geo_far", "schema_hours_mismatch", "schema_name_mismatch", "schema_phone_mismatch", "schema_address_mismatch", "schema_incomplete"]);
const TITLE_MAX = 65;
const GEO_MAX_METERS = 500;

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = digits(a);
  const y = digits(b);
  if (x.length < 7 || y.length < 7) return false;
  return x.slice(-8) === y.slice(-8);
}

function nameFound(name: string, text: string): boolean {
  const wanted = normalizeText(name);
  if (!wanted) return true;
  if (text.includes(wanted)) return true;
  const words = wanted.split(" ").filter((w) => w.length >= 3);
  return words.length > 0 && words.every((w) => text.includes(w));
}

function streetWords(address: string | null): string[] {
  const street = normalizeText((address ?? "").split(/[,–-]/)[0] ?? "");
  return street.split(" ").filter((w) => w.length >= 3 || /^\d+$/.test(w));
}

function streetFound(address: string | null, text: string): boolean {
  const words = streetWords(address);
  if (!words.length) return true;
  return words.filter((w) => text.includes(w)).length / words.length >= 0.75;
}

function meters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

const DAY_NAMES: Record<string, string> = { mo: "MONDAY", tu: "TUESDAY", we: "WEDNESDAY", th: "THURSDAY", fr: "FRIDAY", sa: "SATURDAY", su: "SUNDAY" };
const ORDER = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

export function schemaHours(lines: readonly string[]): string[] {
  const out = new Set<string>();
  for (const line of lines) {
    const spec = line.match(/^([A-Za-z]+)\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/);
    if (spec && ORDER.includes(spec[1]!.toUpperCase())) {
      out.add(`${spec[1]!.toUpperCase()} ${spec[2]!.padStart(5, "0")}-${spec[3]!.padStart(5, "0")}`);
      continue;
    }
    const short = line.match(/^([A-Za-z]{2})(?:-([A-Za-z]{2}))?((?:,[A-Za-z]{2})*)\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/);
    if (!short) continue;
    const from = ORDER.indexOf(DAY_NAMES[short[1]!.toLowerCase()] ?? "");
    const to = short[2] ? ORDER.indexOf(DAY_NAMES[short[2].toLowerCase()] ?? "") : from;
    const days = from >= 0 && to >= from ? ORDER.slice(from, to + 1) : [];
    for (const extra of (short[3] ?? "").split(",").filter(Boolean)) {
      const day = DAY_NAMES[extra.toLowerCase()];
      if (day) days.push(day);
    }
    for (const d of days) out.add(`${d} ${short[4]!.padStart(5, "0")}-${short[5]!.padStart(5, "0")}`);
  }
  return [...out].sort((a, b) => ORDER.indexOf(a.split(" ")[0]!) - ORDER.indexOf(b.split(" ")[0]!) || a.localeCompare(b));
}

const LANG = /^([a-z]{2,3}(-[A-Za-z]{2,4})?(-[A-Za-z0-9]{2,8})?|x-default)$/i;

function pageIssues(page: CrawledPage, start: string): Issue[] {
  const issue = (code: IssueCode, detail: string | null = null): Issue => ({ code, severity: SEVERITY[code], url: page.url, detail });
  if (page.status === 0 || page.status >= 400) return [issue("broken_page", `${page.status || "no answer"}${page.from ? ` ← ${page.from}` : ""}`)];
  if (!page.html) return [];
  const out: Issue[] = [];
  if (!page.title) out.push(issue("missing_title"));
  else if ([...page.title].length > TITLE_MAX) out.push(issue("long_title", String([...page.title].length)));
  if (!page.description) out.push(issue("missing_description"));
  if (!page.h1.length) out.push(issue("missing_h1"));
  else if (page.h1.length > 1) out.push(issue("multiple_h1", String(page.h1.length)));
  if (page.noindex) out.push(issue("noindex"));
  if (page.canonical) {
    const startHost = new URL(start).hostname.replace(/^www\./, "");
    const canonicalHost = new URL(page.canonical).hostname.replace(/^www\./, "");
    if (canonicalHost !== startHost) out.push(issue("canonical_offsite", page.canonical));
    else if (page.canonical.replace(/\/+$/, "") !== page.url.replace(/\/+$/, "")) out.push(issue("canonical_elsewhere", page.canonical));
  }
  const badLang = page.hreflang.filter((h) => !LANG.test(h.lang) || !h.href);
  if (badLang.length) out.push(issue("hreflang_invalid", badLang.map((h) => h.lang || "?").join(", ")));
  if (page.mixed.length) out.push(issue("mixed_content", page.mixed.slice(0, 3).join(" ")));
  if (page.imagesWithoutAlt.length) out.push(issue("images_without_alt", String(page.imagesWithoutAlt.length)));
  if (page.schemaInvalid) out.push(issue("schema_invalid", String(page.schemaInvalid)));
  if (page.product && !page.product.structured) out.push(issue("product_data_missing"));
  else if (page.product?.missing.length) out.push(issue("product_data_incomplete", page.product.missing.join(", ")));
  return out;
}

function duplicates(pages: readonly CrawledPage[], pick: (p: CrawledPage) => string | null, code: IssueCode): Issue[] {
  const groups = new Map<string, string[]>();
  for (const p of pages) {
    const v = pick(p);
    if (!v || !p.html || p.status >= 400) continue;
    const key = normalizeText(v);
    groups.set(key, [...(groups.get(key) ?? []), p.url]);
  }
  return [...groups.values()].filter((urls) => urls.length > 1).flatMap((urls) => urls.map((url) => ({ code, severity: SEVERITY[code], url, detail: String(urls.length) })));
}

function schemaIssues(places: Array<SchemaPlace & { url: string }>, profile: CrawlProfile): Issue[] {
  const out: Issue[] = [];
  const at = (code: IssueCode, url: string | null, detail: string | null = null) => out.push({ code, severity: SEVERITY[code], url, detail });
  const local = places.filter((p) => p.types.some((t) => t !== "Organization"));
  const main = local[0] ?? places[0];
  if (!main) {
    at("schema_missing", null);
    return out;
  }
  const missing = [!main.name && "name", !main.street && "address", !main.telephone && "telephone"].filter(Boolean);
  if (missing.length) at("schema_incomplete", main.url, missing.join(", "));
  if (main.name && profile.name && !nameFound(profile.name, normalizeText(main.name)) && !nameFound(main.name, normalizeText(profile.name))) at("schema_name_mismatch", main.url, main.name);
  if (main.telephone && profile.phone && !samePhone(main.telephone, profile.phone)) at("schema_phone_mismatch", main.url, main.telephone);
  if (main.street && profile.address && !streetFound(profile.address, normalizeText(`${main.street} ${main.locality ?? ""} ${main.postalCode ?? ""}`))) at("schema_address_mismatch", main.url, main.street);
  if (main.latitude !== null && main.longitude !== null && profile.latitude !== null && profile.longitude !== null) {
    const far = meters(main.latitude, main.longitude, profile.latitude, profile.longitude);
    if (far > GEO_MAX_METERS) at("schema_geo_far", main.url, `${Math.round(far)} m`);
  }
  if (profile.hours && profile.hours.length && main.hours.length) {
    const wanted = schemaHours(profile.hours).join(";");
    const found = schemaHours(main.hours).join(";");
    if (found && wanted && found !== wanted) at("schema_hours_mismatch", main.url, main.hours.slice(0, 7).join("; "));
  }
  return out;
}

function siteNap(pages: readonly CrawledPage[], profile: CrawlProfile): Issue[] {
  const ok = pages.filter((p) => p.html && p.status < 400);
  if (!ok.length) return [];
  const text = ok.map((p) => normalizeText(p.text)).join(" ");
  const allDigits = ok.map((p) => digits(p.text)).join(" ") + " " + ok.flatMap((p) => p.phones.map(digits)).join(" ");
  const out: Issue[] = [];
  const site = (code: IssueCode, detail: string | null = null) => out.push({ code, severity: SEVERITY[code], url: null, detail });
  if (!nameFound(profile.name, text)) site("nap_name_missing", profile.name);
  const phone = digits(profile.phone);
  if (phone.length >= 7 && !allDigits.includes(phone.slice(-8))) site("nap_phone_missing", profile.phone);
  if (profile.address && !streetFound(profile.address, text)) site("nap_address_missing", profile.address);
  if (phone.length >= 7) {
    for (const p of ok) {
      const other = p.phones.filter((t) => digits(t).length >= 7 && !samePhone(t, profile.phone) && !digits(profile.phone).endsWith(digits(t).slice(-8)));
      if (other.length) out.push({ code: "nap_phone_other", severity: SEVERITY.nap_phone_other, url: p.url, detail: other.slice(0, 3).join(", ") });
    }
  }
  if (!ok.some((p) => p.phones.length)) site("no_click_to_call");
  if (!ok.some((p) => p.map)) site("no_map");
  return out;
}

function coverage(pages: readonly CrawledPage[], names: readonly string[], code: IssueCode): Issue[] {
  const ok = pages.filter((p) => p.html && p.status < 400);
  const haystacks = ok.map((p) => normalizeText(`${p.title ?? ""} ${p.h1.join(" ")} ${decodeURIComponent(new URL(p.url).pathname).replace(/[-_/]/g, " ")}`));
  return [...new Set(names.map((n) => n.trim()).filter(Boolean))]
    .filter((name) => {
      const wanted = normalizeText(name);
      return wanted && !haystacks.some((h) => h.includes(wanted));
    })
    .map((name) => ({ code, severity: SEVERITY[code], url: null, detail: name }));
}

function speedIssue(speed: Speed | null, home: string): Issue[] {
  if (!speed) return [];
  if (speed.source === "psi" && speed.score < 50) return [{ code: "slow_home", severity: "high", url: home, detail: String(speed.score) }];
  if (speed.source === "psi" && speed.score < 90) return [{ code: "slow_home", severity: "low", url: home, detail: String(speed.score) }];
  if (speed.source === "tempo" && speed.ms > 4000) return [{ code: "slow_home", severity: "medium", url: home, detail: `${(speed.ms / 1000).toFixed(1)} s` }];
  return [];
}

export function scoreOf(issues: readonly Issue[], htmlPages: number): number {
  const byCode = new Map<IssueCode, Issue[]>();
  for (const i of issues) byCode.set(i.code, [...(byCode.get(i.code) ?? []), i]);
  let penalty = 0;
  for (const [code, list] of byCode) {
    const worst = list.some((i) => i.severity === "high") ? "high" : list.some((i) => i.severity === "medium") ? "medium" : "low";
    if (SITE_WIDE.has(code) || code === "service_page_missing" || code === "city_page_missing") {
      penalty += WEIGHT[worst] * Math.min(3, list.length) * (code.endsWith("_page_missing") ? 0.5 : 1.5);
      continue;
    }
    const share = htmlPages ? Math.min(1, list.length / htmlPages) : 1;
    penalty += WEIGHT[worst] * (0.5 + 1.5 * share);
  }
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}

export function analyzeCrawl(input: { start: string; pages: readonly CrawledPage[]; profile: CrawlProfile; speed: Speed | null; robotsBlocked: number; leftInQueue: number; stoppedEarly: boolean }): CrawlSummary {
  const { pages, profile } = input;
  const ok = pages.filter((p) => p.html && p.status > 0 && p.status < 400);
  const places = ok.flatMap((p) => p.places.map((place) => ({ ...place, url: p.url })));
  const issues: Issue[] = [
    ...pages.flatMap((p) => pageIssues(p, input.start)),
    ...duplicates(ok, (p) => p.title, "duplicate_title"),
    ...duplicates(ok, (p) => p.description, "duplicate_description"),
    ...schemaIssues(places, profile),
    ...siteNap(pages, profile),
    ...coverage(ok, profile.services, "service_page_missing"),
    ...coverage(ok, profile.cities, "city_page_missing"),
    ...speedIssue(input.speed, pages[0]?.url ?? input.start),
  ];
  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || ISSUE_CODES.indexOf(a.code) - ISSUE_CODES.indexOf(b.code) || (a.url ?? "").localeCompare(b.url ?? ""));
  return {
    score: scoreOf(issues, ok.length),
    pages: pages.length,
    htmlPages: ok.length,
    brokenPages: pages.filter((p) => p.status === 0 || p.status >= 400).length,
    robotsBlocked: input.robotsBlocked,
    leftInQueue: input.leftInQueue,
    stoppedEarly: input.stoppedEarly,
    issues,
    speed: input.speed,
  };
}

export function issueKey(i: Pick<Issue, "code" | "url" | "detail">): string {
  const detail = i.code === "service_page_missing" || i.code === "city_page_missing" || !i.url ? (i.detail ?? "") : "";
  return `${i.code}|${i.url ?? ""}|${normalizeText(detail)}`;
}

export type CrawlDiff = { added: Issue[]; fixed: Issue[]; scoreChange: number | null };

export function diffCrawls(current: { score: number; issues: readonly Issue[] }, previous: { score: number; issues: readonly Issue[] } | null): CrawlDiff | null {
  if (!previous) return null;
  const before = new Map(previous.issues.map((i) => [issueKey(i), i]));
  const now = new Map(current.issues.map((i) => [issueKey(i), i]));
  return {
    added: [...now.entries()].filter(([k]) => !before.has(k)).map(([, i]) => i),
    fixed: [...before.entries()].filter(([k]) => !now.has(k)).map(([, i]) => i),
    scoreChange: current.score - previous.score,
  };
}
