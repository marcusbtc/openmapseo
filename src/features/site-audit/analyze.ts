export const CHECKS = ["nap", "schema", "map", "services", "speed", "https"] as const;
export const SHOP_CHECKS = ["product", "policies", "copy", "breadcrumb", "speed", "https"] as const;
export type LocalCheckId = (typeof CHECKS)[number];
export type ShopCheckId = (typeof SHOP_CHECKS)[number];
export type CheckId = LocalCheckId | ShopCheckId;

export type AuditView = "local" | "shop";

export const VIEW_CHECKS: Record<AuditView, readonly CheckId[]> = { local: CHECKS, shop: SHOP_CHECKS };

export type CheckState = "ok" | "parcial" | "falta" | "sem_dados";

export type CheckResult<Id extends CheckId = CheckId> = {
  id: Id;
  state: CheckState;
  detail: string;
  values?: Record<string, string | number>;
};

const PROBLEMS = ["quebrada", "noindex", "sem_titulo", "sem_descricao", "sem_h1", "sem_viewport", "lenta", "sem_https"] as const;
export type Problem = (typeof PROBLEMS)[number];

export type ParsedPage = { url: string; status: number; html: string; ms: number };
export type AuditedProfile = {
  nome: string;
  telefone: string | null;
  endereco: string | null;
  cidade: string | null;
  placeId: string | null;
  cid: string | null;
};
export type Speed = { source: "psi"; score: number; lcpMs: number | null } | { source: "tempo"; ms: number };

export type ProductSample = { url: string; name: string | null; price: string | null; currency: string | null; inStock: boolean | null };

export type ShopAudit = { score: number; checks: CheckResult<ShopCheckId>[]; products: number; sample: ProductSample };

export type AuditResult = {
  site: string;
  score: number;
  checks: CheckResult<LocalCheckId>[];
  pages: Array<{ url: string; problems: Problem[] }>;
  speed: Speed | null;
  indexed: number | null;
  toFix: number;
  shop?: ShopAudit | null;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function visibleText(html: string): string {
  return decode(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const so = (s: string) => s.replace(/\D/g, "");

export function attribute(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
}

export function tags(html: string, name: string): string[] {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];
}

export function meta(html: string, name: string): string | null {
  for (const t of tags(html, "meta")) {
    if ((attribute(t, "name") ?? attribute(t, "property") ?? "").toLowerCase() === name) return attribute(t, "content");
  }
  return null;
}

export function title(html: string): string | null {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const t = m ? decode(m[1]).replace(/\s+/g, " ").trim() : "";
  return t || null;
}

export function links(html: string, base: string): string[] {
  const r: string[] = [];
  for (const t of tags(html, "a")) {
    const h = attribute(t, "href");
    if (!h || /^(mailto|tel|javascript|data):/i.test(h.trim())) continue;
    try {
      const u = new URL(h.trim(), base);
      u.hash = "";
      r.push(u.toString());
    } catch {
    }
  }
  return r;
}

export const withoutWww = (h: string) => h.toLowerCase().replace(/^www\./, "");

const PRIORITY = /contat|contact|fale|ubicac|location|local|endereco|direc|servic|service|sobre|about|quem-somos|nosotros/i;
export const FILE = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|docx?|xlsx?)$/i;

export function choosePages(html: string, base: string, max = 6): string[] {
  const host = withoutWww(new URL(base).hostname);
  const seenItems = new Set<string>([base.replace(/\/$/, "")]);
  const internalItems: string[] = [];
  for (const l of links(html, base)) {
    const u = new URL(l);
    if (withoutWww(u.hostname) !== host || FILE.test(u.pathname)) continue;
    const key = l.replace(/\/$/, "");
    if (seenItems.has(key)) continue;
    seenItems.add(key);
    internalItems.push(l);
  }
  const prioritarios = internalItems.filter((l) => PRIORITY.test(new URL(l).pathname));
  const rest = internalItems.filter((l) => !PRIORITY.test(new URL(l).pathname));
  return [...prioritarios, ...rest].slice(0, max);
}

export function stateFromFraction(findings: number, total: number): CheckState {
  if (!total) return "sem_dados";
  if (findings === total) return "ok";
  return findings ? "parcial" : "falta";
}

export function checkNap(profile: AuditedProfile, pages: ParsedPage[]): CheckResult<"nap"> {
  const html = pages.map((p) => p.html).join("\n");
  const text = normalize(visibleText(html));
  const digits = so(visibleText(html)) + " " + (html.match(/tel:[+\d\s().-]+/gi) ?? []).map(so).join(" ");
  const missingItems: string[] = [];
  let total = 0;

  const name = normalize(profile.nome);
  if (name) {
    total++;
    const keywords = name.split(" ").filter((p) => p.length >= 3);
    if (!(text.includes(name) || (keywords.length && keywords.every((p) => text.includes(p))))) missingItems.push("name");
  }

  const tel = so(profile.telefone ?? "");
  if (tel.length >= 7) {
    total++;
    if (!digits.includes(tel.slice(-8))) missingItems.push("phone");
  }

  const street = normalize((profile.endereco ?? "").split(/[,–-]/)[0] ?? "");
  if (street) {
    total++;
    const keywords = street.split(" ").filter((p) => p.length >= 3 || /^\d+$/.test(p));
    const found = keywords.filter((p) => text.includes(p)).length;
    if (!(text.includes(street) || (keywords.length && found / keywords.length >= 0.75))) missingItems.push("address");
  }

  const state = stateFromFraction(total - missingItems.length, total);
  return {
    id: "nap",
    state: state,
    detail: state === "ok" ? "napOk" : state === "sem_dados" ? "napNoData" : "napMissing",
    values: { missing: missingItems.join(","), found: total - missingItems.length, total },
  };
}

const LOCATION_KINDS =
  /LocalBusiness|Store|Restaurant|Dentist|Physician|MedicalClinic|Hotel|LodgingBusiness|AutoRepair|BeautySalon|HairSalon|DaySpa|HealthClub|LegalService|Attorney|RealEstateAgent|FoodEstablishment|CafeOrCoffeeShop|Bakery|BarOrPub|HomeAndConstructionBusiness|Plumber|Electrician|Locksmith|ProfessionalService|AutomotiveBusiness|EntertainmentBusiness|FinancialService|SportsActivityLocation|VeterinaryCare|PetStore|ChildCare|EmergencyService|GovernmentOffice|TravelAgency|InsuranceAgency/;

export function jsonLdObjects(html: string): Array<Record<string, unknown>> {
  const r: Array<Record<string, unknown>> = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      r.push(o);
      if (o["@graph"]) visit(o["@graph"]);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
    }
  }
  return r;
}

export function checkSchema(pages: ParsedPage[]): CheckResult<"schema"> {
  const objs = pages.flatMap((p) => jsonLdObjects(p.html));
  const kind = (o: Record<string, unknown>) => [o["@type"]].flat().map(String).join(" ");
  const locations = objs.filter((o) => LOCATION_KINDS.test(kind(o)));
  const complete = locations.find((o) => o.address && o.telephone);
  if (complete) return { id: "schema", state: "ok", detail: "schemaOk", values: { type: kind(complete) } };
  if (locations.length) return { id: "schema", state: "parcial", detail: "schemaIncomplete", values: { type: kind(locations[0]) } };
  if (objs.some((o) => /Organization/.test(kind(o)))) return { id: "schema", state: "parcial", detail: "schemaOrganization" };
  return { id: "schema", state: "falta", detail: "schemaMissing" };
}

const MAP = /(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page\/|share\.google\/)/i;

export function checkMap(profile: AuditedProfile, pages: ParsedPage[]): CheckResult<"map"> {
  let embedded = false;
  let link = false;
  let ofProfile = false;
  for (const p of pages) {
    for (const t of tags(p.html, "iframe")) {
      const src = attribute(t, "src") ?? attribute(t, "data-src") ?? "";
      if (MAP.test(src)) {
        embedded = true;
        if ((profile.cid && src.includes(profile.cid)) || (profile.placeId && src.includes(profile.placeId))) ofProfile = true;
      }
    }
    for (const l of links(p.html, p.url)) {
      if (MAP.test(l)) {
        link = true;
        if ((profile.cid && l.includes(profile.cid)) || (profile.placeId && l.includes(profile.placeId))) ofProfile = true;
      }
    }
  }
  if (embedded && (link || ofProfile)) return { id: "map", state: "ok", detail: ofProfile ? "mapProfile" : "mapOk" };
  if (embedded || link) return { id: "map", state: "parcial", detail: embedded ? "mapNoLink" : "mapLinkOnly" };
  return { id: "map", state: "falta", detail: "mapMissing" };
}

export function checkServices(services: string[], pages: ParsedPage[]): CheckResult<"services"> {
  const names = [...new Set(services.map(normalize).filter(Boolean))];
  if (!names.length) return { id: "services", state: "sem_dados", detail: "servicesNoData" };
  const text = normalize(pages.map((p) => `${visibleText(p.html)} ${new URL(p.url).pathname.replace(/[-_/]/g, " ")}`).join(" "));
  const findings = names.filter((n) => text.includes(n));
  const missingItems = names.length - findings.length;
  const state = findings.length / names.length >= 0.8 ? "ok" : findings.length ? "parcial" : "falta";
  return { id: "services", state: state, detail: state === "ok" ? "servicesOk" : "servicesMissing", values: { found: findings.length, total: names.length, missing: missingItems } };
}

export function checkSpeed(v: Speed | null): CheckResult<"speed"> {
  if (!v) return { id: "speed", state: "sem_dados", detail: "speedNoData" };
  if (v.source === "psi") {
    const state = v.score >= 90 ? "ok" : v.score >= 50 ? "parcial" : "falta";
    return { id: "speed", state: state, detail: "speedPsi", values: { score: v.score, lcp: v.lcpMs === null ? "" : (v.lcpMs / 1000).toFixed(1) } };
  }
  const state = v.ms < 1500 ? "ok" : v.ms < 4000 ? "parcial" : "falta";
  return { id: "speed", state: state, detail: "speedTime", values: { s: (v.ms / 1000).toFixed(1) } };
}

const hasViewport = (html: string) => /width\s*=\s*device-width/i.test(meta(html, "viewport") ?? "");

export function checkHttps(initial: ParsedPage): CheckResult<"https"> {
  const safe = initial.url.startsWith("https://");
  const phone = hasViewport(initial.html);
  const state = safe && phone ? "ok" : safe || phone ? "parcial" : "falta";
  return { id: "https", state: state, detail: state === "ok" ? "httpsOk" : !safe ? "httpsMissing" : "viewportMissing" };
}

export function pageProblems(p: ParsedPage): Problem[] {
  if (p.status >= 400 || p.status === 0) return ["quebrada"];
  const r: Problem[] = [];
  const robots = `${meta(p.html, "robots") ?? ""} ${meta(p.html, "googlebot") ?? ""}`;
  if (/noindex/i.test(robots)) r.push("noindex");
  if (!title(p.html)) r.push("sem_titulo");
  if (!(meta(p.html, "description") ?? "").trim()) r.push("sem_descricao");
  if (!/<h1\b[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/i.test(p.html)) r.push("sem_h1");
  if (!hasViewport(p.html)) r.push("sem_viewport");
  if (!p.url.startsWith("https://")) r.push("sem_https");
  if (p.ms > 4000) r.push("lenta");
  return r;
}

const LOCAL_WEIGHTS: Record<LocalCheckId, number> = { nap: 25, schema: 15, map: 10, services: 15, speed: 20, https: 15 };
const SHOP_WEIGHTS: Record<ShopCheckId, number> = { product: 30, policies: 20, copy: 15, breadcrumb: 10, speed: 15, https: 10 };
const WEIGHTS: Record<AuditView, Partial<Record<CheckId, number>>> = { local: LOCAL_WEIGHTS, shop: SHOP_WEIGHTS };

export function rating(checks: readonly CheckResult[], view: AuditView = "local"): number {
  const weight = (id: CheckId) => WEIGHTS[view][id] ?? 0;
  let gain = 0;
  let total = 0;
  for (const c of checks) {
    if (c.state === "sem_dados") continue;
    total += weight(c.id);
    gain += c.state === "ok" ? weight(c.id) : c.state === "parcial" ? weight(c.id) / 2 : 0;
  }
  return total ? Math.round((gain / total) * 100) : 0;
}

export function pointsBack(checks: readonly CheckResult[], view: AuditView = "local"): Map<CheckId, number> {
  const weight = (id: CheckId) => WEIGHTS[view][id] ?? 0;
  const measured = checks.filter((c) => c.state !== "sem_dados");
  const total = measured.reduce((sum, c) => sum + weight(c.id), 0);
  const lost = measured
    .filter((c) => c.state !== "ok")
    .map((c) => ({ id: c.id, exact: ((c.state === "parcial" ? weight(c.id) / 2 : weight(c.id)) / total) * 100 }));
  const points = new Map(lost.map(({ id, exact }) => [id, Math.floor(exact)]));
  let left = (total ? 100 - rating(checks, view) : 0) - [...points.values()].reduce((sum, n) => sum + n, 0);
  for (const { id } of [...lost].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left <= 0) break;
    points.set(id, (points.get(id) ?? 0) + 1);
    left -= 1;
  }
  return points;
}

export function audit(input: {
  site: string;
  perfil: AuditedProfile;
  servicos: string[];
  paginas: ParsedPage[];
  velocidade: Speed | null;
  indexadas: number | null;
}): AuditResult {
  const { paginas } = input;
  const validItems = paginas.filter((p) => p.status > 0 && p.status < 400);
  const checks: CheckResult<LocalCheckId>[] = [
    checkNap(input.perfil, validItems),
    checkSchema(validItems),
    checkMap(input.perfil, validItems),
    checkServices(input.servicos, validItems),
    checkSpeed(input.velocidade),
    checkHttps(paginas[0]),
  ];
  const withProblem = paginas.map((p) => ({ url: p.url, problems: pageProblems(p) })).filter((p) => p.problems.length);
  const toFix = checks.filter((c) => c.state === "falta" || c.state === "parcial").length + withProblem.reduce((s, p) => s + p.problems.length, 0);
  return {
    site: input.site,
    score: rating(checks),
    checks,
    pages: withProblem,
    speed: input.velocidade,
    indexed: input.indexadas,
    toFix,
  };
}

export function homeUnread(result: AuditResult): boolean {
  return result.pages.some((page) => page.url === result.site && page.problems.includes("quebrada"));
}

function checksOf<Id extends CheckId>(raw: unknown[], ids: readonly Id[]): CheckResult<Id>[] {
  return (raw as CheckResult<Id>[]).filter((c) => !!c && ids.includes(c.id) && ["ok", "parcial", "falta", "sem_dados"].includes(c.state) && typeof c.detail === "string");
}

function shopOf(raw: ShopAudit | null | undefined): ShopAudit | null | undefined {
  if (!raw) return raw;
  if (typeof raw.score !== "number" || !Array.isArray(raw.checks) || !raw.sample) return undefined;
  return { score: raw.score, checks: checksOf(raw.checks, SHOP_CHECKS), products: raw.products, sample: raw.sample };
}

export function resultOf(raw: unknown): AuditResult | null {
  const o = raw as Partial<AuditResult> | null;
  if (!o || typeof o !== "object" || typeof o.site !== "string" || typeof o.score !== "number" || !Array.isArray(o.checks) || !Array.isArray(o.pages)) return null;
  const checks = checksOf(o.checks, CHECKS);
  const pages = o.pages
    .filter((p) => p && typeof p.url === "string" && Array.isArray(p.problems))
    .map((p) => ({ url: p.url, problems: p.problems.filter((x): x is Problem => (PROBLEMS as readonly string[]).includes(x)) }));
  const shop = shopOf(o.shop);
  return {
    site: o.site,
    score: o.score,
    checks: checks,
    pages: pages,
    speed: o.speed ?? null,
    indexed: typeof o.indexed === "number" ? o.indexed : null,
    toFix: typeof o.toFix === "number" ? o.toFix : 0,
    ...(shop === undefined ? {} : { shop }),
  };
}
