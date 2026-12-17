import "server-only";

import { AccountApiError, errorBody, INTERNAL_ERROR } from "./failures";
import { authenticateAccount, rateLimitHeaders, runAccountAction } from "./run";
import { actionForRoute, methodsForRoute, type AccountContext } from "./tools";

type Method = "GET" | "POST";

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers });
}

type CsvAnswer = { filename: string; csv: string };

function csvResponse(answer: CsvAnswer, headers: Record<string, string>): Response {
  return new Response(answer.csv, {
    status: 200,
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${answer.filename.replace(/[^\w.-]/g, "_")}"`, "cache-control": "no-store", ...headers },
  });
}

function errorResponse(error: AccountApiError, headers: Record<string, string> = {}): Response {
  const body = errorBody(error);
  const retry: Record<string, string> = body.retryAfterSeconds === undefined ? {} : { "Retry-After": String(body.retryAfterSeconds) };
  return json({ error: { code: body.code, message: body.message } }, body.status, { ...retry, ...headers });
}

async function readInput(request: Request, method: Method): Promise<Record<string, unknown>> {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  if (method === "GET") return query;
  const text = (await request.text().catch(() => "")).trim();
  if (!text) return query;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (body === undefined || body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new AccountApiError(400, "invalid_json", "Send a JSON object as the body, or no body when the action takes no input.");
  }
  return { ...query, ...(body as Record<string, unknown>) };
}

function wrongMethod(method: string, path: string[]): Response {
  const allowed = methodsForRoute(path);
  if (allowed.length === 0) return errorResponse(new AccountApiError(404, "route_not_found", "Route not found. GET /api/account/v1 lists the actions."));
  return errorResponse(new AccountApiError(405, "method_not_allowed", `${method} is not allowed on this route. Use ${allowed.join(" or ")}.`), { Allow: allowed.join(", ") });
}

export async function answerAccountRequest(request: Request, path: string[]): Promise<Response> {
  let context: AccountContext | null = null;
  try {
    const method = request.method.toUpperCase();
    const route = method === "GET" || method === "POST" ? actionForRoute(method, path) : null;
    if (!route) return wrongMethod(method, path);
    context = await authenticateAccount(request);
    const input = await readInput(request, route.action.method);
    const data = await runAccountAction(context, route.action, { ...input, ...route.params });
    const headers = rateLimitHeaders(context);
    return route.action.format === "csv" ? csvResponse(data as CsvAnswer, headers) : json(data, 200, headers);
  } catch (error) {
    if (error instanceof AccountApiError) return errorResponse(error, context ? rateLimitHeaders(context) : {});
    console.error("[account-api]", error);
    return errorResponse(INTERNAL_ERROR);
  }
}
