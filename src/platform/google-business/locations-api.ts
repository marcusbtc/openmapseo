export const ACCOUNTS_URL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
export const INFO_URL = "https://mybusinessbusinessinformation.googleapis.com/v1";

export const ACCOUNTS_PAGE = 20;
export const LOCATIONS_PAGE = 100;
export const MAX_PAGES = 100;

const READ_LOCATIONS = ["name", "title", "storefrontAddress", "phoneNumbers", "websiteUri", "categories.primaryCategory", "metadata", "openInfo"].join(",");

type AccountKind = "PERSONAL" | "LOCATION_GROUP" | "ORGANIZATION" | "USER_GROUP" | "OUTRO";

export type BusinessAccount = { id: string; nome: string; tipo: AccountKind };

export type BusinessLocation = {
  id: string;
  conta: string;
  location: string;
  title: string;
  address: string | null;
  city: string | null;
  phone: string | null;
  site: string | null;
  category: string | null;
  placeId: string | null;
  mapsLink: string | null;
  verified: boolean | null;
  closed: boolean;
};

export type BusinessList = {
  contas: Array<BusinessAccount & { locais: BusinessLocation[]; erro: string | null }>;
  total: number;
  calls: number;
};

export type Fetcher = (url: string) => Promise<unknown>;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const field = (o: unknown, ...c: string[]): unknown => c.reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o);

const KINDS: readonly AccountKind[] = ["PERSONAL", "LOCATION_GROUP", "ORGANIZATION", "USER_GROUP"];

export function readAccount(raw: unknown): BusinessAccount | null {
  const id = text(field(raw, "name"));
  if (!id || !/^accounts\/[\w-]+$/.test(id)) return null;
  const kind = text(field(raw, "type"));
  return { id, nome: text(field(raw, "accountName")) ?? id, tipo: KINDS.find((t) => t === kind) ?? "OUTRO" };
}

export function readLocation(raw: unknown, account: string): BusinessLocation | null {
  const local = text(field(raw, "name"))?.match(/(locations\/[\w-]+)$/)?.[1];
  if (!local) return null;
  const end = field(raw, "storefrontAddress");
  const rows = list(field(end, "addressLines")).filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  const city = text(field(end, "locality"));
  const address = [...rows, text(field(end, "sublocality")), city, text(field(end, "administrativeArea"))].filter(Boolean).join(", ");
  const voice = field(raw, "metadata", "hasVoiceOfMerchant");
  const status = text(field(raw, "openInfo", "status"));
  return {
    id: `${account}/${local}`,
    conta: account,
    location: local,
    title: text(field(raw, "title")) ?? "Sem nome",
    address: address || null,
    city,
    phone: text(field(raw, "phoneNumbers", "primaryPhone")),
    site: text(field(raw, "websiteUri")),
    category: text(field(raw, "categories", "primaryCategory", "displayName")),
    placeId: text(field(raw, "metadata", "placeId")),
    mapsLink: text(field(raw, "metadata", "mapsUri")),
    verified: typeof voice === "boolean" ? voice : null,
    closed: status === "CLOSED_PERMANENTLY",
  };
}

async function paginate(ask: Fetcher, base: string, size: number, counter: { n: number }): Promise<unknown[]> {
  const pages: unknown[] = [];
  let token: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const url: string = `${base}${base.includes("?") ? "&" : "?"}pageSize=${size}${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`;
    counter.n += 1;
    const page: unknown = await ask(url);
    pages.push(page);
    token = text(field(page, "nextPageToken"));
    if (!token) break;
  }
  return pages;
}

export async function collectBusinesses(ask: Fetcher): Promise<BusinessList> {
  const counter = { n: 0 };
  const accountPages = await paginate(ask, ACCOUNTS_URL, ACCOUNTS_PAGE, counter);
  const views = new Set<string>();
  const accounts: BusinessAccount[] = [];
  for (const page of accountPages) {
    for (const raw of list(field(page, "accounts"))) {
      const c = readAccount(raw);
      if (c && !views.has(c.id)) {
        views.add(c.id);
        accounts.push(c);
      }
    }
  }
  const output: BusinessList["contas"] = [];
  for (const account of accounts) {
    if (account.tipo === "USER_GROUP") continue;
    try {
      const pages = await paginate(ask, `${INFO_URL}/${account.id}/locations?readMask=${READ_LOCATIONS}`, LOCATIONS_PAGE, counter);
      const seenItems = new Set<string>();
      const locations: BusinessLocation[] = [];
      for (const page of pages) {
        for (const raw of list(field(page, "locations"))) {
          const l = readLocation(raw, account.id);
          if (l && !seenItems.has(l.id)) {
            seenItems.add(l.id);
            locations.push(l);
          }
        }
      }
      output.push({ ...account, locais: locations, erro: null });
    } catch (e) {
      output.push({ ...account, locais: [], erro: e instanceof Error ? e.message.slice(0, 200) : "erro" });
    }
  }
  return { contas: output, total: output.reduce((s, c) => s + c.locais.length, 0), calls: counter.n };
}
