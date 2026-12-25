import { field, list, str } from "./json";

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type GoogleFailureCode = "token" | "permissao" | "api_desligada" | "limite" | "recusado" | "nao_encontrado" | "indisponivel";

export type GoogleFailure = { code: GoogleFailureCode; status: number; body: unknown };

type Caller = {
  token: string;
  fetch?: Fetch;
  timeoutMs?: number;
  cutAnswerIsEmpty?: boolean;
  failed: (failure: GoogleFailure) => Error;
};

export function googleCaller({ token, fetch: send = fetch, timeoutMs = 15_000, cutAnswerIsEmpty = false, failed }: Caller) {
  return async (method: "GET" | "POST" | "PATCH" | "PUT", url: string, body?: unknown): Promise<unknown> => {
    let response: Response;
    try {
      response = await send(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch {
      throw failed({ code: "indisponivel", status: 0, body: null });
    }
    const answer = parsed(cutAnswerIsEmpty ? await response.text().catch(() => "") : await response.text());
    if (!response.ok) throw failed({ code: codeOf(response.status, answer), status: response.status, body: answer });
    return answer;
  };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function codeOf(status: number, body: unknown): GoogleFailureCode {
  const said = JSON.stringify(body ?? "");
  if (status === 401) return "token";
  if (status === 403 && /SERVICE_DISABLED|accessNotConfigured|has not been used/.test(said)) return "api_desligada";
  if (status === 403) return "permissao";
  if (status === 404) return "nao_encontrado";
  if (status === 429 || /RESOURCE_EXHAUSTED|RATE_LIMIT/.test(said)) return "limite";
  if (status >= 400 && status < 500) return "recusado";
  return "indisponivel";
}

export function lacksScope(status: number, body: unknown): boolean {
  return status === 403 && /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient(Permissions|.*scope)/i.test(JSON.stringify(body ?? ""));
}

export function refusalText({ code, body }: GoogleFailure): string | null {
  if (code !== "recusado") return null;
  return str(field(body, "error", "message"))?.replace(/\s+/g, " ").slice(0, 200) ?? null;
}

export function refusalWithReasons(failure: GoogleFailure): string | null {
  if (failure.code !== "recusado") return null;
  const text = refusalText(failure);
  const reasons = list(field(failure.body, "error", "details"))
    .flatMap((detail) => [detail, ...list(field(detail, "fieldViolations"))])
    .map((entry) => field(entry, "reason"))
    .filter((reason) => typeof reason === "string" && /^[A-Z0-9_]{3,80}$/.test(reason));
  const named = [...new Set(reasons)].slice(0, 3);
  return named.length ? `${text ?? "Refused"} (${named.join(", ")})` : text;
}

const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?(\/[\w/-]*)?$/;

export function loopbackBase(override: string | undefined, fallback: string): string {
  const value = override?.trim();
  return value && LOOPBACK.test(value) ? value.replace(/\/$/, "") : fallback;
}
