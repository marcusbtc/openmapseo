import { dollarsToMicroUsd, microUsd, type MicroUsd } from "@/features/gbp/money";
import { callMonid } from "@/platform/dataforseo/monid";

const DIRECT_TIMEOUT_MS = 120_000;

export const BUSINESS_INFO_LIVE = "business_data/google/my_business_info/live";
export const BUSINESS_INFO_LIVE_COST = microUsd(5_400);

export type DataForSeoCall = {
  endpoint: string;
  body: unknown;
  quotedCostMicroUsd: MicroUsd;
  metodo?: "GET" | "POST";
};

type CallEntry = {
  endpoint: string;
  statusHttp: number;
  costMicroUsd: MicroUsd;
  taskId: string | null;
  ok: boolean;
  error: string | null;
};

export type CallResponse = {
  registro: CallEntry;
  body: unknown;
};

export type DataForSeoAccess = { via: "monid"; apiKey: string } | { via: "dataforseo"; login: string; password: string };

type Deps = {
  fetch: typeof fetch;
  access: DataForSeoAccess;
  wait?: (ms: number) => Promise<void>;
};

export type ProviderReply = { httpStatus: number; body: unknown; error: string | null };

export function dataForSeoCredentials(): DataForSeoAccess | null {
  const apiKey = process.env.MONID_API_KEY?.trim() ?? "";
  if (apiKey) return { via: "monid", apiKey };
  const login = process.env.DATAFORSEO_LOGIN?.trim() ?? "";
  const password = process.env.DATAFORSEO_PASSWORD?.trim() ?? "";
  return login && password ? { via: "dataforseo", login, password } : null;
}

export const BUSINESS_INFO_LOCATION = 2840;

export function businessKeyword(name: string, city: string | null): string {
  const place = city?.trim() ?? "";
  if (!place || name.toLowerCase().includes(place.toLowerCase())) return name;
  return `${name} ${place}`;
}

export function businessInfoRequest(name: string, city: string | null): DataForSeoCall {
  return {
    endpoint: BUSINESS_INFO_LIVE,
    quotedCostMicroUsd: BUSINESS_INFO_LIVE_COST,
    body: [{ keyword: businessKeyword(name, city), language_code: "pt", location_code: BUSINESS_INFO_LOCATION }],
  };
}

function bodyCost(body: unknown, quoted: MicroUsd, ok: boolean): MicroUsd {
  if (body && typeof body === "object" && typeof (body as { cost?: unknown }).cost === "number") {
    return dollarsToMicroUsd((body as { cost: number }).cost);
  }
  return ok ? quoted : microUsd(0);
}

function taskId(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const tasks = (body as { tasks?: unknown }).tasks;
  const task = Array.isArray(tasks) ? tasks[0] : null;
  if (!task || typeof task !== "object") return null;
  const id = (task as { id?: unknown }).id;
  return typeof id === "string" ? id : null;
}

function statusApi(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const code = (body as { status_code?: unknown }).status_code;
  return typeof code === "number" ? code : null;
}

async function callDirect(call: DataForSeoCall, fetcher: typeof fetch, login: string, password: string): Promise<ProviderReply> {
  const auth = Buffer.from(`${login}:${password}`).toString("base64");
  const get = call.metodo === "GET";
  const response = await fetcher(`https://api.dataforseo.com/v3/${call.endpoint}`, {
    method: get ? "GET" : "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    ...(get ? {} : { body: JSON.stringify(call.body) }),
    signal: AbortSignal.timeout(DIRECT_TIMEOUT_MS),
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { httpStatus: response.status, body, error: null };
}

export async function callDataForSeo(call: DataForSeoCall, deps: Deps): Promise<CallResponse> {
  try {
    const { access } = deps;
    const reply =
      access.via === "monid"
        ? await callMonid(call, { fetch: deps.fetch, apiKey: access.apiKey, wait: deps.wait })
        : await callDirect(call, deps.fetch, access.login, access.password);
    const code = statusApi(reply.body);
    const ok = reply.httpStatus >= 200 && reply.httpStatus < 300 && (code === null || code === 20000);
    return {
      body: reply.body,
      registro: {
        endpoint: call.endpoint,
        statusHttp: reply.httpStatus,
        costMicroUsd: bodyCost(reply.body, call.quotedCostMicroUsd, ok),
        taskId: taskId(reply.body),
        ok,
        error: ok ? null : (reply.error ?? `HTTP ${reply.httpStatus}`),
      },
    };
  } catch (e) {
    return {
      body: null,
      registro: {
        endpoint: call.endpoint,
        statusHttp: 0,
        costMicroUsd: microUsd(0),
        taskId: null,
        ok: false,
        error: e instanceof Error ? e.message : "falha de rede",
      },
    };
  }
}
