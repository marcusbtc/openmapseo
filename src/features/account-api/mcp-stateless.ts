import "server-only";

import type { WindowAnswer } from "./action";
import type { NeedsApproval } from "./agent-set/approval";

export type McpId = string | number | null | undefined;
export type McpMessage = { jsonrpc?: string; id?: McpId; method?: string; params?: Record<string, unknown> };

const STATELESS_VERSION = "2026-07-28";
const VERSION_FIELD = "io.modelcontextprotocol/protocolVersion";
const CAPABILITIES_FIELD = "io.modelcontextprotocol/clientCapabilities";
const SERVER_INFO_FIELD = "io.modelcontextprotocol/serverInfo";
const UNSUPPORTED_VERSION = -32022;
const CACHE_MS = 5 * 60_000;
const APPROVAL = "approval";

const metaOf = (message: McpMessage) => (message.params?._meta ?? {}) as Record<string, unknown>;
const versionOf = (message: McpMessage) => metaOf(message)[VERSION_FIELD];
const isStateless = (message: McpMessage) => versionOf(message) === STATELESS_VERSION;

export const cacheable = (message: McpMessage) => (isStateless(message) ? { ttlMs: CACHE_MS, cacheScope: "private" } : {});

export function completed(message: McpMessage, reply: unknown): unknown {
  const { result } = (reply ?? {}) as { result?: object };
  return result && isStateless(message) ? { ...(reply as object), result: { resultType: "complete", ...result } } : reply;
}

export function discovered({ serverInfo, ...rest }: { capabilities: object; instructions: string; serverInfo: object }) {
  return { supportedVersions: [STATELESS_VERSION], ...rest, ttlMs: CACHE_MS, cacheScope: "private", _meta: { [SERVER_INFO_FIELD]: serverInfo } };
}

export function refusedVersion(message: McpMessage) {
  const requested = versionOf(message);
  if (requested === undefined || requested === STATELESS_VERSION) return null;
  return { jsonrpc: "2.0", id: message.id ?? null, error: { code: UNSUPPORTED_VERSION, message: `Unsupported protocol version: ${String(requested)}`, data: { supported: [STATELESS_VERSION], requested } } };
}

export const isRefusedVersion = (reply: unknown) => (reply as { error?: { code?: number } }).error?.code === UNSUPPORTED_VERSION;

export function canAskPerson(message: McpMessage): boolean {
  const { elicitation } = (metaOf(message)[CAPABILITIES_FIELD] ?? {}) as { elicitation?: Record<string, unknown> };
  return isStateless(message) && Boolean(elicitation) && (Object.keys(elicitation!).length === 0 || "form" in elicitation!);
}

export function approvalWindow({ question, pass }: NeedsApproval) {
  return {
    resultType: "input_required",
    inputRequests: { [APPROVAL]: { method: "elicitation/create", params: { mode: "form", message: question, requestedSchema: { type: "object", properties: {} } } } },
    requestState: pass ?? "",
  };
}

export function windowAnswer(message: McpMessage): WindowAnswer | undefined {
  const { inputResponses, requestState } = message.params ?? {};
  if (!inputResponses || !canAskPerson(message)) return undefined;
  const answer = (inputResponses as Record<string, { action?: string }>)[APPROVAL];
  if (answer?.action === "accept" && typeof requestState === "string") return { accepted: requestState };
  return answer?.action === "decline" ? "declined" : "unanswered";
}
