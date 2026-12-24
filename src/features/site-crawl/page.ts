import { visibleText } from "@/features/site-audit/analyze";
import { readProductPage, type ProductPage } from "@/features/site-audit/product-page";

export type SchemaPlace = {
  types: string[];
  name: string | null;
  telephone: string | null;
  street: string | null;
  locality: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  hours: string[];
};

export type PageFacts = {
  url: string;
  status: number;
  ms: number;
  html: boolean;
  title: string | null;
  description: string | null;
  h1: string[];
  canonical: string | null;
  hreflang: Array<{ lang: string; href: string }>;
  noindex: boolean;
  links: string[];
  images: number;
  imagesWithoutAlt: string[];
  mixed: string[];
  phones: string[];
  map: boolean;
  schemaTypes: string[];
  schemaInvalid: number;
  places: SchemaPlace[];
  product: ProductPage | null;
  text: string;
};

type Obj = Record<string, unknown>;

const ENTITY = /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s: string): string {
  return s.replace(ENTITY, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const squash = (s: string) => decode(s).replace(/\s+/g, " ").trim();

export function tagsOf(html: string, name: string): string[] {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];
}

export function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
}

function inner(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "gi"))].map((m) => squash((m[1] ?? "").replace(/<[^>]+>/g, " "))).filter(Boolean);
}

function meta(html: string, key: string): string | null {
  for (const t of tagsOf(html, "meta")) {
    if ((attr(t, "name") ?? attr(t, "property") ?? "").toLowerCase() === key) return attr(t, "content");
  }
  return null;
}

function absolute(href: string | null, base: string): string | null {
  const raw = href?.trim();
  if (!raw || /^(mailto|javascript|data|tel|sms|whatsapp):/i.test(raw)) return null;
  try {
    const u = new URL(raw, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

const MAP = /(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page\/|share\.google\/|openstreetmap\.org|maps\.apple\.com|waze\.com\/(ul|live-map))/i;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

function typesOf(o: Obj): string[] {
  return [o["@type"]].flat().filter((t): t is string => typeof t === "string");
}

const PLACE_TYPES =
  /LocalBusiness|Organization|Store|Restaurant|Dentist|Physician|MedicalClinic|MedicalBusiness|Hospital|Hotel|LodgingBusiness|AutoRepair|BeautySalon|HairSalon|DaySpa|HealthClub|LegalService|Attorney|RealEstateAgent|FoodEstablishment|CafeOrCoffeeShop|Bakery|BarOrPub|HomeAndConstructionBusiness|Plumber|Electrician|Locksmith|ProfessionalService|AutomotiveBusiness|EntertainmentBusiness|FinancialService|SportsActivityLocation|VeterinaryCare|PetStore|ChildCare|EmergencyService|TravelAgency|InsuranceAgency|Optician|Pharmacy/;

function hoursOf(o: Obj): string[] {
  const out: string[] = [];
  for (const raw of [o.openingHours].flat()) if (typeof raw === "string" && raw.trim()) out.push(raw.trim());
  for (const spec of [o.openingHoursSpecification].flat()) {
    if (!spec || typeof spec !== "object") continue;
    const s = spec as Obj;
    const days = [s.dayOfWeek].flat().map((d) => String(d ?? "").replace(/^.*\//, "")).filter(Boolean);
    const opens = str(s.opens);
    const closes = str(s.closes);
    if (days.length && opens && closes) for (const d of days) out.push(`${d} ${opens.slice(0, 5)}-${closes.slice(0, 5)}`);
  }
  return out;
}

function placeOf(o: Obj): SchemaPlace {
  const address = [o.address].flat()[0];
  const a = address && typeof address === "object" ? (address as Obj) : {};
  const geo = o.geo && typeof o.geo === "object" ? (o.geo as Obj) : {};
  return {
    types: typesOf(o),
    name: str(o.name),
    telephone: str(o.telephone),
    street: typeof address === "string" ? address : str(a.streetAddress),
    locality: str(a.addressLocality),
    postalCode: str(a.postalCode),
    latitude: num(geo.latitude),
    longitude: num(geo.longitude),
    hours: hoursOf(o),
  };
}

function schemaOf(html: string): { types: string[]; invalid: number; places: SchemaPlace[] } {
  const objects: Obj[] = [];
  let invalid = 0;
  const visit = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (v && typeof v === "object") {
      const o = v as Obj;
      objects.push(o);
      if (o["@graph"]) visit(o["@graph"]);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse((m[1] ?? "").trim()));
    } catch {
      invalid += 1;
    }
  }
  const types = [...new Set(objects.flatMap(typesOf))];
  return { types, invalid, places: objects.filter((o) => typesOf(o).some((t) => PLACE_TYPES.test(t))).map(placeOf) };
}

const SUBRESOURCES: Array<[string, string]> = [
  ["img", "src"],
  ["script", "src"],
  ["iframe", "src"],
  ["source", "src"],
  ["video", "src"],
  ["audio", "src"],
  ["embed", "src"],
];

function mixedContent(html: string, pageUrl: string): string[] {
  if (!pageUrl.startsWith("https://")) return [];
  const found = new Set<string>();
  for (const [tag, name] of SUBRESOURCES) for (const t of tagsOf(html, tag)) {
    const v = attr(t, name)?.trim();
    if (v && /^http:\/\//i.test(v)) found.add(v);
  }
  for (const t of tagsOf(html, "link")) {
    const rel = (attr(t, "rel") ?? "").toLowerCase();
    const href = attr(t, "href")?.trim();
    if (href && /^http:\/\//i.test(href) && /stylesheet|icon|preload|manifest/.test(rel)) found.add(href);
  }
  return [...found].slice(0, 20);
}

export function readPage({ url, status, ms, contentType, body }: { url: string; status: number; ms: number; contentType: string; body: string }): PageFacts {
  const html = /html|xml/i.test(contentType) || (!contentType && /<html|<body|<head/i.test(body));
  const empty: PageFacts = { url, status, ms, html: false, title: null, description: null, h1: [], canonical: null, hreflang: [], noindex: false, links: [], images: 0, imagesWithoutAlt: [], mixed: [], phones: [], map: false, schemaTypes: [], schemaInvalid: 0, places: [], product: null, text: "" };
  if (!html || !body) return empty;
  const head = body.match(/<head\b[\s\S]*?<\/head>/i)?.[0] ?? body;
  const title = body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const canonical = tagsOf(head, "link").find((t) => (attr(t, "rel") ?? "").toLowerCase().split(/\s+/).includes("canonical"));
  const hreflang = tagsOf(head, "link")
    .filter((t) => (attr(t, "rel") ?? "").toLowerCase() === "alternate" && attr(t, "hreflang"))
    .map((t) => ({ lang: (attr(t, "hreflang") ?? "").trim(), href: (attr(t, "href") ?? "").trim() }));
  const robots = `${meta(body, "robots") ?? ""} ${meta(body, "googlebot") ?? ""}`;
  const images = tagsOf(body, "img");
  const schema = schemaOf(body);
  const anchors = tagsOf(body, "a");
  const links = [...new Set(anchors.map((t) => absolute(attr(t, "href"), url)).filter((x): x is string => x !== null))];
  const phones = [...new Set(anchors.map((t) => attr(t, "href")?.trim() ?? "").filter((h) => /^tel:/i.test(h)).map((h) => decodeURIComponent(h.slice(4)).trim()))];
  const frames = [...tagsOf(body, "iframe").map((t) => attr(t, "src") ?? attr(t, "data-src") ?? ""), ...links];
  return {
    url,
    status,
    ms,
    html: true,
    title: title ? squash(title[1] ?? "") || null : null,
    description: squash(meta(body, "description") ?? "") || null,
    h1: inner(body, "h1"),
    canonical: canonical ? absolute(attr(canonical, "href"), url) : null,
    hreflang,
    noindex: /noindex/i.test(robots),
    links,
    images: images.length,
    imagesWithoutAlt: images
      .filter((t) => {
        const alt = attr(t, "alt");
        const decorative = (attr(t, "role") ?? "") === "presentation" || attr(t, "aria-hidden") === "true";
        return alt === null && !decorative;
      })
      .map((t) => absolute(attr(t, "src") ?? attr(t, "data-src"), url) ?? "")
      .slice(0, 20),
    mixed: mixedContent(body, url),
    phones,
    map: frames.some((f) => MAP.test(f)),
    schemaTypes: schema.types,
    schemaInvalid: schema.invalid,
    places: schema.places,
    product: status < 400 ? readProductPage(body, url) : null,
    text: visibleText(body).slice(0, 60_000),
  };
}
