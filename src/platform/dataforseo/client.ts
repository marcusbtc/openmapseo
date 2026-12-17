import { dollarsToMicroUsd, microUsd, type MicroUsd } from "@/features/gbp/money";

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

type Deps = {
  fetch: typeof fetch;
  login: string;
  password: string;
};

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

export async function callDataForSeo(call: DataForSeoCall, deps: Deps): Promise<CallResponse> {
  const url = `https://api.dataforseo.com/v3/${call.endpoint}`;
  const auth = Buffer.from(`${deps.login}:${deps.password}`).toString("base64");
  try {
    const get = call.metodo === "GET";
    const response = await deps.fetch(url, {
      method: get ? "GET" : "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      ...(get ? {} : { body: JSON.stringify(call.body) }),
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    const code = statusApi(body);
    const ok = response.ok && (code === null || code === 20000);
    return {
      body,
      registro: {
        endpoint: call.endpoint,
        statusHttp: response.status,
        costMicroUsd: bodyCost(body, call.quotedCostMicroUsd, ok),
        taskId: taskId(body),
        ok,
        error: ok ? null : `HTTP ${response.status}`,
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
