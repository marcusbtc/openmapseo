export const ACCOUNTS_URL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
export const INFO_URL = "https://mybusinessbusinessinformation.googleapis.com/v1";

export const ACCOUNTS_PAGE = 20;
export const LOCATIONS_PAGE = 100;
export const MAX_PAGES = 100;

const READ_LOCATIONS = ["name", "title", "storefrontAddress", "phoneNumbers", "websiteUri", "categories", "metadata", "openInfo"].join(",");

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
  additionalCategories: string[];
  placeId: string | null;
  mapsLink: string | null;
  verified: boolean | null;
  closed: boolean;
};

export type AccountFailure = { code: string; status: number | null };

export type AccountRead = BusinessAccount & { locais: BusinessLocation[]; erro: AccountFailure | null; count: number; shared: number; sharedLocations: string[] };

export type PendingInvitation = { name: string; googleAccount: string; targetType: "ACCOUNT" | "LOCATION"; targetName: string; address: string | null; role: string | null };

export type BusinessList = {
  contas: AccountRead[];
  total: number;
  calls: number;
  invitations: PendingInvitation[];
  invitationsReadFor: string[];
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
    additionalCategories: [...new Set(list(field(raw, "categories", "additionalCategories")).map((c) => text(field(c, "displayName"))).filter((c) => c !== null))],
    placeId: text(field(raw, "metadata", "placeId")),
    mapsLink: text(field(raw, "metadata", "mapsUri")),
    verified: typeof voice === "boolean" ? voice : null,
    closed: status === "CLOSED_PERMANENTLY",
  };
}

const TOKEN_FAILURES = new Set(["invalidToken", "expiredToken"]);

export function failureOf(error: unknown): AccountFailure {
  const code = field(error, "failure");
  const status = field(error, "status");
  return { code: typeof code === "string" ? code : "unknown", status: typeof status === "number" ? status : null };
}

function isTokenFailure(error: unknown): boolean {
  return TOKEN_FAILURES.has(failureOf(error).code);
}

async function paginate(ask: Fetcher, base: string, size: number | null, counter: { n: number }): Promise<unknown[]> {
  const pages: unknown[] = [];
  let token: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const params = [size ? `pageSize=${size}` : null, token ? `pageToken=${encodeURIComponent(token)}` : null].filter(Boolean).join("&");
    const url: string = params ? `${base}${base.includes("?") ? "&" : "?"}${params}` : base;
    counter.n += 1;
    const page: unknown = await ask(url);
    pages.push(page);
    token = text(field(page, "nextPageToken"));
    if (!token) break;
  }
  return pages;
}

async function readAccounts(ask: Fetcher, counter: { n: number }): Promise<BusinessAccount[]> {
  const accountPages = await paginate(ask, ACCOUNTS_URL, ACCOUNTS_PAGE, counter);
  const seen = new Set<string>();
  const accounts: BusinessAccount[] = [];
  for (const page of accountPages) {
    for (const raw of list(field(page, "accounts"))) {
      const c = readAccount(raw);
      if (c && !seen.has(c.id)) {
        seen.add(c.id);
        accounts.push(c);
      }
    }
  }
  return [...accounts.filter((a) => a.tipo !== "USER_GROUP"), ...accounts.filter((a) => a.tipo === "USER_GROUP")];
}

async function readAccountLocations(ask: Fetcher, account: BusinessAccount, listed: Set<string>, counter: { n: number }): Promise<AccountRead> {
  const pages = await paginate(ask, `${INFO_URL}/${account.id}/locations?readMask=${READ_LOCATIONS}`, LOCATIONS_PAGE, counter);
  const seenItems = new Set<string>();
  const locations: BusinessLocation[] = [];
  const shared: string[] = [];
  for (const page of pages) {
    for (const raw of list(field(page, "locations"))) {
      const l = readLocation(raw, account.id);
      if (!l || seenItems.has(l.id)) continue;
      seenItems.add(l.id);
      if (account.tipo === "USER_GROUP" && listed.has(l.location)) shared.push(l.location);
      else locations.push(l);
    }
  }
  for (const l of locations) listed.add(l.location);
  return { ...account, locais: locations, erro: null, count: seenItems.size, shared: shared.length, sharedLocations: shared };
}

export function readInvitation(raw: unknown, account: string): PendingInvitation | null {
  const name = text(field(raw, "name"));
  if (!name || !/^accounts\/[\w-]+\/invitations\/[\w-]+$/.test(name)) return null;
  const location = field(raw, "targetLocation");
  const target = field(raw, "targetAccount");
  const targetName = location ? text(field(location, "locationName")) : text(field(target, "accountName"));
  return {
    name,
    googleAccount: account,
    targetType: location ? "LOCATION" : "ACCOUNT",
    targetName: (targetName ?? name).slice(0, 200),
    address: location ? text(field(location, "address")) : null,
    role: text(field(raw, "role")),
  };
}

async function readInvitations(ask: Fetcher, accounts: AccountRead[], counter: { n: number }): Promise<Pick<BusinessList, "invitations" | "invitationsReadFor">> {
  const invitations = new Map<string, PendingInvitation>();
  const readFor: string[] = [];
  for (const account of accounts.filter((a) => !a.erro)) {
    try {
      const pages = await paginate(ask, `${ACCOUNTS_URL.replace(/\/accounts$/, "")}/${account.id}/invitations`, null, counter);
      for (const raw of pages.flatMap((page) => list(field(page, "invitations")))) {
        const invitation = readInvitation(raw, account.id);
        if (invitation && !invitations.has(invitation.name)) invitations.set(invitation.name, invitation);
      }
      readFor.push(account.id);
    } catch (e) {
      if (failureOf(e).code === "rateLimited" || isTokenFailure(e)) break;
    }
  }
  return { invitations: [...invitations.values()], invitationsReadFor: readFor };
}

export async function collectBusinesses(ask: Fetcher): Promise<BusinessList> {
  const counter = { n: 0 };
  const accounts = await readAccounts(ask, counter);
  const listed = new Set<string>();
  const output: AccountRead[] = [];
  for (const account of accounts) {
    try {
      output.push(await readAccountLocations(ask, account, listed, counter));
    } catch (e) {
      if (isTokenFailure(e)) throw e;
      output.push({ ...account, locais: [], erro: failureOf(e), count: 0, shared: 0, sharedLocations: [] });
    }
  }
  const invitations = await readInvitations(ask, output, counter);
  return { contas: output, total: output.reduce((s, c) => s + c.locais.length, 0), calls: counter.n, ...invitations };
}
