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

const LOCATIONS: Record<Country, { codigo: number; language: string }> = {
  BR: { codigo: 2076, language: "pt" },
  PY: { codigo: 2600, language: "es" },
  AR: { codigo: 2032, language: "es" },
  UY: { codigo: 2858, language: "es" },
  CL: { codigo: 2152, language: "es" },
  MX: { codigo: 2484, language: "es" },
  CO: { codigo: 2170, language: "es" },
  PT: { codigo: 2620, language: "pt" },
  ES: { codigo: 2724, language: "es" },
  US: { codigo: 2840, language: "en" },
};

export type NapBase = { name: string; address: string | null; phone: string | null; city: string | null };

export type SearchRequest = { tipo: "nome" | "telefone"; endpoint: string; corpo: unknown };

export function checkRequests(nap: NapBase, country: Country): SearchRequest[] {
  const local = LOCATIONS[country];
  const base = { location_code: local.codigo, language_code: local.language, depth: DEPTH };
  const name = [nap.name, nap.city && !nap.name.toLowerCase().includes(nap.city.toLowerCase()) ? nap.city : null].filter(Boolean).join(" ");
  const requests: SearchRequest[] = [{ tipo: "nome", endpoint: ORGANIC_LIVE, corpo: [{ ...base, keyword: name }] }];
  if (nap.phone) requests.push({ tipo: "telefone", endpoint: ORGANIC_LIVE, corpo: [{ ...base, keyword: nationalPhone(nap.phone, country) }] });
  return requests;
}

export type OrganicResult = { url: string; titulo: string; trecho: string; host?: string | null };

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
    .map((i) => ({ url: str(i.url), titulo: str(i.title), trecho: str(i.description), host: resultHost(i) }));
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

export type Candidate = { diretorio: Directory; result: OrganicResult };

export function candidates(results: OrganicResult[], country: Country): Candidate[] {
  const diretorios = countryDirectories(country);
  const views = new Set<string>();
  const output: Candidate[] = [];
  for (const r of results) {
    const d = urlDirectory(r.host ? `https://${r.host}/` : r.url, diretorios);
    const key = r.url.replace(/[#?].*$/, "").replace(/\/$/, "");
    if (!d || views.has(key)) continue;
    views.add(key);
    output.push({ diretorio: d, result: r });
  }
  return output;
}

export function checkCitation(nap: NapBase, c: Candidate, page: string | null): Citation | null {
  const snippet = `${c.result.titulo}\n${c.result.trecho}`;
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
    directory: c.diretorio.id,
    directoryName: c.diretorio.nome,
    url: c.result.url,
    title: c.result.titulo,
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
  const diretorios = countryDirectories(country);
  const citations = bestPerDirectory(checkedOnes.filter((c): c is Citation => c !== null)).sort(
    (a, b) => WEIGHT[b.state] - WEIGHT[a.state] || a.directoryName.localeCompare(b.directoryName),
  );
  const findings = new Set(citations.map((c) => c.directory));
  const missing = diretorios.filter((d) => !findings.has(d.id)).map((d) => ({ directory: d.id, name: d.nome, signupUrl: d.cadastro }));
  const points = citations.reduce((s, c) => s + (c.state === "consistente" ? 1 : c.state === "incompleta" ? 0.5 : 0), 0);
  return {
    country,
    nap,
    citations,
    missing,
    totalDirectories: diretorios.length,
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
  perfilId: string;
  reference: string;
  result: CheckOutcome;
  creditos: number;
  costMicroUsd: number;
  feitaEm: Date;
};

type SearchResponse = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };

type CitationsReference = `citacoes:${string}`;

export type CheckDeps = {
  agora: () => Date;
  credentials: () => boolean;
  search: (request: SearchRequest) => Promise<SearchResponse>;
  pagina: (url: string) => Promise<string | null>;
  recente: (accountId: string, profileId: string, reference: string, since: Date) => Promise<{ consistencia: number | null } | null>;
  debitar: (accountId: string, reference: CitationsReference) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  gravar: (v: StoredCheck) => Promise<void>;
};

export type CitationsActionResult =
  | { ok: true; achadas: number; divergentes: number; charged: number; repetida: boolean }
  | { ok: false; codigo: "saldo"; saldo: number }
  | { ok: false; codigo: "sem_acesso" | "api" | "invalido" | "sem_nap" };

export async function verifyNow(input: { accountId: string; perfilId: string; nap: NapBase; chave: string }, deps: CheckDeps): Promise<CitationsActionResult> {
  const { accountId, perfilId, nap, chave } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(chave)) return { ok: false, codigo: "invalido" };
  if (!nap.name.trim()) return { ok: false, codigo: "sem_nap" };
  const reference: CitationsReference = `citacoes:${perfilId}:${chave}`;
  const now = deps.agora();
  const since = new Date(now.getTime() - CHECK_TTL_MIN * 60_000);
  const recent = await deps.recente(accountId, perfilId, reference, since);
  if (recent) return { ok: true, achadas: 0, divergentes: 0, charged: 0, repetida: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  return chargedWork(
    { reference, book: () => deps.debitar(accountId, reference), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference) },
    ({ saldo }): CitationsActionResult => ({ ok: false, codigo: "saldo", saldo }),
    async ({ charged }): Promise<CitationsActionResult> => {
      try {
        const country = businessCountry(nap.phone, nap.address);
        const responses = await Promise.all(checkRequests(nap, country).map((p) => deps.search(p)));
        if (responses.some((r) => !r.ok || taskFailed(r.corpo))) return { ok: false, codigo: "api" };
        const found = candidates(responses.flatMap((r) => organicFromBody(r.corpo)), country);
        const pages = await Promise.all(found.map((c, i) => (i < MAX_PAGES ? deps.pagina(c.result.url).catch(() => null) : Promise.resolve(null))));
        const result = buildResult(nap, country, found.map((c, i) => checkCitation(nap, c, pages[i] ?? null)));
        await deps.gravar({ accountId, perfilId, reference, result, creditos: charged, costMicroUsd: responses.reduce((s, r) => s + r.costMicroUsd, 0), feitaEm: now });
        return { ok: true, achadas: result.citations.length, divergentes: result.citations.filter((c) => c.state === "divergente").length, charged, repetida: false };
      } catch {
        return { ok: false, codigo: "api" };
      }
    },
  );
}

