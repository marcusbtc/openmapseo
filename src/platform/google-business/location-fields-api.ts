import { LocalPostsError, requestGoogle, type GoogleErrorCode } from "./local-posts-api";
import {
  attributesPatch,
  LIVE_READ_MASK,
  locationEditPatch,
  locationPatch,
  maskFields,
  readAttributeMetadata,
  readAttributes,
  readFieldValues,
  readLanguage,
  readServiceArea,
  type AttributeMeta,
  type FieldValues,
  type LocationEdit,
  type ProtectedField,
  type ServiceArea,
} from "./location-fields";

export const BUSINESS_INFO_V1 = "https://mybusinessbusinessinformation.googleapis.com/v1";

const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?(\/[\w/-]*)?$/;

export function businessInfoBase(override: string | undefined = process.env.GOOGLE_BUSINESS_INFO_API_URL): string {
  const value = override?.trim();
  return value && LOOPBACK.test(value) ? value.replace(/\/$/, "") : BUSINESS_INFO_V1;
}

export type LiveProfile = {
  values: FieldValues;
  google: FieldValues;
  googleFields: ProtectedField[];
  pendingFields: ProtectedField[];
  attributesRead: boolean;
  serviceArea?: ServiceArea | null;
  languageCode?: string | null;
};

export type LocationFieldsErrorCode = Exclude<GoogleErrorCode, "nada_mudou" | "nao_editavel">;

export class LocationFieldsError extends Error {
  constructor(
    readonly code: LocationFieldsErrorCode,
    readonly detail: string | null = null,
  ) {
    super(code);
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

function asFieldsError(e: unknown): unknown {
  if (!(e instanceof LocalPostsError)) return e;
  const code = e.codigo === "nada_mudou" || e.codigo === "nao_editavel" ? "recusado" : e.codigo;
  return new LocationFieldsError(code, e.detalhe);
}

export function locationFieldsClient({ token, location, fetch: f = fetch, base = businessInfoBase() }: { token: string; location: string; fetch?: Fetch; base?: string }) {
  const id = location.match(/(locations\/[\w-]+)$/)?.[1];
  if (!id) throw new LocationFieldsError("nao_encontrado", "location without the business id");
  const url = `${base}/${id}`;

  async function ask(method: "GET" | "PATCH", address: string, body?: unknown): Promise<unknown> {
    try {
      return await requestGoogle(f, token, method, address, body);
    } catch (e) {
      throw asFieldsError(e);
    }
  }

  async function attributes(): Promise<{ read: boolean; value: unknown }> {
    try {
      return { read: true, value: readAttributes(await ask("GET", `${url}/attributes`)) };
    } catch (e) {
      if (e instanceof LocationFieldsError && (e.code === "recusado" || e.code === "nao_encontrado" || e.code === "permissao")) return { read: false, value: null };
      throw e;
    }
  }

  return {
    async read(): Promise<LiveProfile> {
      const [raw, attrs] = await Promise.all([ask("GET", `${url}?readMask=${LIVE_READ_MASK}`), attributes()]);
      const values: FieldValues = { ...readFieldValues(raw), attributes: attrs.value };
      const meta = (raw as { metadata?: { hasGoogleUpdated?: unknown } } | null)?.metadata;
      let google: FieldValues = {};
      let googleFields: ProtectedField[] = [];
      let pendingFields: ProtectedField[] = [];
      if (meta?.hasGoogleUpdated === true) {
        const updated = (await ask("GET", `${url}:getGoogleUpdated?readMask=${LIVE_READ_MASK}`)) as { location?: unknown; diffMask?: unknown; pendingMask?: unknown } | null;
        googleFields = maskFields(updated?.diffMask).filter((f) => f !== "attributes");
        pendingFields = maskFields(updated?.pendingMask);
        const all = readFieldValues(updated?.location);
        google = Object.fromEntries(googleFields.map((f) => [f, all[f] ?? null]));
      }
      return { values, google, googleFields, pendingFields, attributesRead: attrs.read, serviceArea: readServiceArea((raw as { serviceArea?: unknown } | null)?.serviceArea), languageCode: readLanguage(raw) };
    },
    async write(field: ProtectedField, value: unknown, live: unknown): Promise<void> {
      if (field === "attributes") {
        const patch = attributesPatch(id, value, live);
        if (!patch) return;
        await ask("PATCH", `${url}/attributes?attributeMask=${encodeURIComponent(patch.mask)}`, patch.body);
        return;
      }
      const patch = locationPatch(field, value);
      await ask("PATCH", `${url}?updateMask=${patch.mask}`, patch.body);
    },
    async writeLocation(edit: LocationEdit): Promise<void> {
      const patch = locationEditPatch(edit);
      if (!patch.mask) return;
      await ask("PATCH", `${url}?updateMask=${encodeURIComponent(patch.mask)}`, patch.body);
    },
    async attributeMetadata(languageCode: string, scope: { categoryName: string | null; regionCode: string | null } = { categoryName: null, regionCode: null }): Promise<AttributeMeta[]> {
      const found: AttributeMeta[] = [];
      let token: string | null = null;
      const where: Record<string, string> = scope.categoryName && scope.regionCode ? { categoryName: scope.categoryName, regionCode: scope.regionCode, languageCode } : { parent: id };
      for (let page = 0; page < ATTRIBUTE_PAGES; page++) {
        const query = new URLSearchParams({ ...where, pageSize: "200", ...(token ? { pageToken: token } : {}) });
        const raw = (await ask("GET", `${base}/attributes?${query}`)) as { nextPageToken?: unknown } | null;
        found.push(...readAttributeMetadata(raw));
        token = typeof raw?.nextPageToken === "string" && raw.nextPageToken ? raw.nextPageToken : null;
        if (!token) break;
      }
      return found;
    },
    categories(term: string, regionCode: string, languageCode: string): Promise<GoogleCategory[]> {
      return searchCategories({ token, term, regionCode, languageCode, fetch: f, base });
    },
    async ownCategories(): Promise<unknown> {
      return readFieldValues(await ask("GET", `${url}?readMask=categories`)).categories ?? null;
    },
    async categoryNames(names: readonly string[], languageCode: string): Promise<GoogleCategory[]> {
      if (!names.length) return [];
      const query = new URLSearchParams({ languageCode, view: "BASIC" });
      for (const name of names) query.append("names", name);
      return readCategoryList(await ask("GET", `${base}/categories:batchGet?${query}`));
    },
  };
}

export type LocationFieldsClient = ReturnType<typeof locationFieldsClient>;

const ATTRIBUTE_PAGES = 5;

export type GoogleCategory = { name: string; displayName: string };

const CATEGORY_PAGE = 10;

function readCategoryList(raw: unknown): GoogleCategory[] {
  const list = (raw as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(list)) return [];
  return list
    .map((c) => c as { name?: unknown; displayName?: unknown })
    .filter((c): c is GoogleCategory => typeof c.name === "string" && c.name.startsWith("categories/") && typeof c.displayName === "string" && c.displayName.trim() !== "")
    .map((c) => ({ name: c.name, displayName: c.displayName.trim() }));
}

export async function searchCategories({
  token,
  term,
  regionCode,
  languageCode,
  fetch: f = fetch,
  base = businessInfoBase(),
}: {
  token: string;
  term: string;
  regionCode: string;
  languageCode: string;
  fetch?: Fetch;
  base?: string;
}): Promise<GoogleCategory[]> {
  const wanted = term.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!wanted) return [];
  const query = new URLSearchParams({ regionCode: regionCode.toUpperCase(), languageCode, filter: `displayName=${wanted}`, view: "BASIC", pageSize: String(CATEGORY_PAGE) });
  let raw: unknown;
  try {
    raw = await requestGoogle(f, token, "GET", `${base}/categories?${query}`);
  } catch (e) {
    throw asFieldsError(e);
  }
  return readCategoryList(raw);
}
