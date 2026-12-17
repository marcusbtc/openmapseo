import { LocalPostsError, requestGoogle, type GoogleErrorCode } from "./local-posts-api";
import { attributesPatch, LIVE_READ_MASK, locationPatch, maskFields, readAttributes, readFieldValues, type FieldValues, type ProtectedField } from "./location-fields";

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
      return { values, google, googleFields, pendingFields, attributesRead: attrs.read };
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
  };
}

export type LocationFieldsClient = ReturnType<typeof locationFieldsClient>;
