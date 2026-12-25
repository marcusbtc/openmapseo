import { chargedWork } from "@/features/gbp/charged-work";
import { taskFailed } from "@/platform/dataforseo/queue";
import { resultHost } from "@/platform/dataforseo/serp-item";

import { urlDirectory, countryDirectories, type Directory, type Country } from "./directories";
import { checkAddress, checkPhone, firstPhone, nameMatches, businessCountry, nationalPhone, type AddressState, type PhoneState } from "./nap";

export const ORGANIC_LIVE = "serp/google/organic/live/advanced";
const DEPTH = 20;
export const SEARCH_COST_MICRO_USD = 4_000;
export const CHECK_TTL_MIN = 10;
const MAX_PAGES = 10;

const LOCATIONS: Record<Country, { code: number; language: string }> = {
  BR: { code: 2076, language: "pt" },
  PY: { code: 2600, language: "es" },
  AR: { code: 2032, language: "es" },
  UY: { code: 2858, language: "es" },
  CL: { code: 2152, language: "es" },
  MX: { code: 2484, language: "es" },
  CO: { code: 2170, language: "es" },
  PT: { code: 2620, language: "pt" },
  ES: { code: 2724, language: "es" },
  US: { code: 2840, language: "en" },
};

export type NapBase = { name: string; address: string | null; phone: string | null; city: string | null };

export type SearchRequest = { type: "nome" | "telefone"; endpoint: string; corpo: unknown };

export function checkRequests(nap: NapBase, country: Country): SearchRequest[] {
  const local = LOCATIONS[country];
  const base = { location_code: local.code, language_code: local.language, depth: DEPTH };
  const name = [nap.name, nap.city && !nap.name.toLowerCase().includes(nap.city.toLowerCase()) ? nap.city : null].filter(Boolean).join(" ");
  const requests: SearchRequest[] = [{ type: "nome", endpoint: ORGANIC_LIVE, corpo: [{ ...base, keyword: name }] }];
  if (nap.phone) requests.push({ type: "telefone", endpoint: ORGANIC_LIVE, corpo: [{ ...base, keyword: nationalPhone(nap.phone, country) }] });
  return requests;
}

export type OrganicResult = { url: string; title: string; snippet: string; host?: string | null };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function organicFromBody(body: unknown): OrganicResult[] {
  const task = obj(list(obj(body).tasks)[0]);
  const result = obj(list(task.result)[0]);
  return list(result.items)
    .map(obj)
    .filter((i) => i.type === "organic" && str(i.url))
    .map((i) => ({ url: str(i.url), title: str(i.title), snippet: str(i.description), host: resultHost(i) }));
}

export type CitationState = "consistente" | "divergente" | "incompleta";

export type Citation = {
  directory: string;
  directoryName: string;
  url: string;
  title: string;
  name: boolean;
  phone: PhoneState;
  otherPhone?: string | null;
  address: AddressState;
  source: "pagina" | "trecho";
  state: CitationState;
};

type Missing = { directory: string; name: string; signupUrl: string };

export type CheckOutcome = {
  country: Country;
  nap: NapBase;
  citations: Citation[];
  missing: Missing[];
  totalDirectories: number;
  consistency: number | null;
};

export type Candidate = { directory: Directory; result: OrganicResult };

export function candidates(results: OrganicResult[], country: Country): Candidate[] {
  const directories = countryDirectories(country);
  const views = new Set<string>();
  const output: Candidate[] = [];
  for (const r of results) {
    const d = urlDirectory(r.host ? `https://${r.host}/` : r.url, directories);
    const key = r.url.replace(/[#?].*$/, "").replace(/\/$/, "");
    if (!d || views.has(key)) continue;
    views.add(key);
    output.push({ directory: d, result: r });
  }
  return output;
}

export function checkCitation(nap: NapBase, c: Candidate, page: string | null): Citation | null {
  const snippet = `${c.result.title}\n${c.result.snippet}`;
  const text = `${snippet}\n${page ?? ""}`;
  const name = nameMatches(nap.name, text);
  const phone: PhoneState = checkPhone(nap.phone, text) === "confere" ? "confere" : checkPhone(nap.phone, snippet);
  if (!name && phone !== "confere") return null;
  const address = checkAddress(nap.address, text);
  let state: CitationState;
  if (phone === "diferente" || !name) state = "divergente";
  else if ((phone === "confere" || !nap.phone) && (address === "confere" || !nap.address)) state = "consistente";
  else state = "incompleta";
  return {
    directory: c.directory.id,
    directoryName: c.directory.name,
    url: c.result.url,
    title: c.result.title,
    name: name,
    phone: phone,
    otherPhone: phone === "diferente" ? firstPhone(snippet) : null,
    address: address,
    source: page ? "pagina" : "trecho",
    state: state,
  };
}

const WEIGHT: Record<CitationState, number> = { divergente: 2, consistente: 1, incompleta: 0 };

function bestPerDirectory(citations: Citation[]): Citation[] {
  const byDirectory = new Map<string, Citation>();
  for (const c of citations) {
    const current = byDirectory.get(c.directory);
    if (!current || WEIGHT[c.state] > WEIGHT[current.state]) byDirectory.set(c.directory, c);
  }
  return [...byDirectory.values()];
}

export function buildResult(nap: NapBase, country: Country, checkedOnes: Array<Citation | null>): CheckOutcome {
  const directories = countryDirectories(country);
  const citations = bestPerDirectory(checkedOnes.filter((c): c is Citation => c !== null)).sort(
    (a, b) => WEIGHT[b.state] - WEIGHT[a.state] || a.directoryName.localeCompare(b.directoryName),
  );
  const findings = new Set(citations.map((c) => c.directory));
  const missing = directories.filter((d) => !findings.has(d.id)).map((d) => ({ directory: d.id, name: d.name, signupUrl: d.signupUrl }));
  const points = citations.reduce((s, c) => s + (c.state === "consistente" ? 1 : c.state === "incompleta" ? 0.5 : 0), 0);
  return {
    country,
    nap,
    citations,
    missing,
    totalDirectories: directories.length,
    consistency: citations.length > 0 ? Math.round((points / citations.length) * 100) : null,
  };
}

export function htmlText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

export type StoredCheck = {
  accountId: string;
  profileId: string;
  reference: string;
  result: CheckOutcome;
  credits: number;
  costMicroUsd: number;
  checkedAt: Date;
};

type SearchResponse = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };

type CitationsReference = `citacoes:${string}`;

export type CheckDeps = {
  agora: () => Date;
  credentials: () => boolean;
  search: (request: SearchRequest) => Promise<SearchResponse>;
  pagina: (url: string) => Promise<string | null>;
  recente: (accountId: string, profileId: string, reference: string, since: Date) => Promise<{ consistency: number | null } | null>;
  debitar: (accountId: string, reference: CitationsReference) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  gravar: (v: StoredCheck) => Promise<void>;
};

export type CitationsActionResult =
  | { ok: true; found: number; mismatches: number; charged: number; repeated: boolean }
  | { ok: false; codigo: "saldo"; balance: number }
  | { ok: false; codigo: "sem_acesso" | "api" | "invalido" | "sem_nap" };

export async function verifyNow(input: { accountId: string; perfilId: string; nap: NapBase; chave: string }, deps: CheckDeps): Promise<CitationsActionResult> {
  const { accountId, perfilId: profileId, nap, chave: key } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, codigo: "invalido" };
  if (!nap.name.trim()) return { ok: false, codigo: "sem_nap" };
  const reference: CitationsReference = `citacoes:${profileId}:${key}`;
  const now = deps.agora();
  const since = new Date(now.getTime() - CHECK_TTL_MIN * 60_000);
  const recent = await deps.recente(accountId, profileId, reference, since);
  if (recent) return { ok: true, found: 0, mismatches: 0, charged: 0, repeated: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  return chargedWork(
    { reference, book: () => deps.debitar(accountId, reference), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference) },
    ({ saldo: balance }): CitationsActionResult => ({ ok: false, codigo: "saldo", balance }),
    async ({ charged }): Promise<CitationsActionResult> => {
      try {
        const country = businessCountry(nap.phone, nap.address);
        const responses = await Promise.all(checkRequests(nap, country).map((p) => deps.search(p)));
        if (responses.some((r) => !r.ok || taskFailed(r.corpo))) return { ok: false, codigo: "api" };
        const found = candidates(responses.flatMap((r) => organicFromBody(r.corpo)), country);
        const pages = await Promise.all(found.map((c, i) => (i < MAX_PAGES ? deps.pagina(c.result.url).catch(() => null) : Promise.resolve(null))));
        const result = buildResult(nap, country, found.map((c, i) => checkCitation(nap, c, pages[i] ?? null)));
        await deps.gravar({ accountId, profileId, reference, result, credits: charged, costMicroUsd: responses.reduce((s, r) => s + r.costMicroUsd, 0), checkedAt: now });
        return { ok: true, found: result.citations.length, mismatches: result.citations.filter((c) => c.state === "divergente").length, charged, repeated: false };
      } catch {
        return { ok: false, codigo: "api" };
      }
    },
  );
}

