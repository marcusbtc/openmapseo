import type { KeyObject } from "node:crypto";

import { readExtensionList, type ExtensionList } from "@/features/leads/extension-list";

import { readProfileBody, type ExtensionListing, type ProfileRequest } from "./profile";
import { summarizePreAnalysis } from "./pre-analysis";
import { openToken, signToken } from "./token";

export type Entry = { accountId: string; userId?: string | null; exp: number; revokedAt: number | null };

export type Store = {
  read(jti: string): Promise<Entry | null>;
  write(jti: string, entry: Entry): Promise<void>;
};

export const HOURLY_LIMITS = { profile: 120, leads: 60, report: 10 } as const;

export type LimitedAction = keyof typeof HOURLY_LIMITS;

export type Deps = {
  now: number;
  publicKey: Uint8Array;
  store: Store;
  account: (accountId: string) => Promise<{ name: string; balance: number } | null>;
  mayWrite: (accountId: string, userId: string) => Promise<boolean>;
  secondsToWait: (action: LimitedAction, accountId: string) => number | null;
  profile: (request: ProfileRequest) => Promise<ExtensionListing>;
  annotate: (bugReport: { url: string; selector: string; message: string; version: string }) => Promise<void>;
  saveLeads: (accountId: string, list: Extract<ExtensionList, { ok: true }>) => Promise<{ id: string; repeated: boolean }>;
};

type AnswerBody = { ok: boolean; [field: string]: unknown };

export type ExtensionAnswer = { status: number; body: AnswerBody; retryAfter?: number };

const BUG_REPORT_KEYS = new Set(["url", "selector", "message", "version"]);

function accountView(row: { name: string; balance: number } | null) {
  if (!row || !row.name.trim() || row.name.includes("@")) return { ok: false as const, code: "no-account" as const };
  return { ok: true as const, name: row.name.trim(), credits: row.balance };
}

export async function issuePairing(
  { accountId, userId }: { accountId: string; userId: string | null },
  deps: { now: number; privateKey: KeyObject; store: Store; jti: string },
) {
  const exp = Math.floor(deps.now / 1000) + 7 * 24 * 60 * 60;
  const token = signToken(deps.privateKey, { v: 1, exp, jti: deps.jti });
  await deps.store.write(deps.jti, { accountId, userId, exp, revokedAt: null });
  return { ok: true as const, token, exp };
}

async function pairedEntry(token: string, deps: Deps) {
  const open = openToken(token, deps.publicKey, deps.now);
  if (!open.ok) return open;
  const entry = await deps.store.read(open.jti);
  if (!entry || entry.revokedAt != null) return { ok: false as const, code: "revoked" as const };
  if (entry.exp * 1000 <= deps.now) return { ok: false as const, code: "expired" as const };
  if (entry.userId && !(await deps.mayWrite(entry.accountId, entry.userId))) return { ok: false as const, code: "revoked" as const };
  return { ok: true as const, jti: open.jti, entry };
}

async function withinLimit(action: LimitedAction, accountId: string, deps: Deps, work: () => Promise<AnswerBody>): Promise<ExtensionAnswer> {
  const retryAfter = deps.secondsToWait(action, accountId);
  if (retryAfter !== null) return { status: 429, body: { ok: false, code: "rate_limited" }, retryAfter };
  return { status: 200, body: await work() };
}

function readBugReport(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false as const, code: "body" as const };
  const fields = raw as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (!BUG_REPORT_KEYS.has(key)) return { ok: false as const, code: "body" as const };
  }
  if (typeof fields.url !== "string" || typeof fields.selector !== "string" || typeof fields.message !== "string" || typeof fields.version !== "string") {
    return { ok: false as const, code: "body" as const };
  }
  let url: URL;
  try {
    url = new URL(fields.url);
  } catch {
    return { ok: false as const, code: "body" as const };
  }
  const hostOk = url.protocol === "https:" && (url.hostname === "business.google.com" || /(^|\.)google\./.test(url.hostname));
  const short = fields.url.length <= 500 && fields.selector.length <= 120 && fields.message.length <= 500 && fields.version.length <= 20;
  const clean = !/<[a-z!/]/i.test(fields.message) && !/<[a-z!/]/i.test(fields.selector);
  if (!hostOk || !short || !clean) return { ok: false as const, code: "body" as const };
  return { ok: true as const, bugReport: { url: fields.url, selector: fields.selector, message: fields.message, version: fields.version } };
}

export function tokenFromHeader(value: string | null): string | null {
  if (!value) return null;
  const [kind, token] = value.split(" ");
  if (kind !== "Bearer" || !token) return null;
  return token;
}

export async function execute(method: "GET" | "POST", action: string, token: string | null, body: unknown, deps: Deps): Promise<ExtensionAnswer> {
  if (!token) return { status: 401, body: { ok: false, code: "malformed" } };
  const paired = await pairedEntry(token, deps);
  if (!paired.ok) return { status: 401, body: paired };
  const { accountId } = paired.entry;
  const account = accountView(await deps.account(accountId));
  if (!account.ok) return { status: 401, body: account };
  if (action === "account" && method === "GET") return { status: 200, body: account };
  if (action === "revoke" && method === "POST") {
    await deps.store.write(paired.jti, { ...paired.entry, revokedAt: deps.now });
    return { status: 200, body: { ok: true } };
  }
  if (action === "profile" && method === "POST") {
    const read = readProfileBody(body);
    if (!read.ok) return { status: 400, body: read };
    return withinLimit("profile", accountId, deps, async () => ({ ok: true, ...(await deps.profile(read.request)) }));
  }
  if (action === "pre-analysis" && method === "POST") {
    const summary = summarizePreAnalysis(body);
    return { status: summary.ok ? 200 : 400, body: summary };
  }
  if (action === "leads" && method === "POST") {
    const list = readExtensionList(body);
    if (!list.ok) return { status: 400, body: list };
    return withinLimit("leads", accountId, deps, async () => {
      const stored = await deps.saveLeads(accountId, list);
      return { ok: true, listId: stored.id, url: `/app/leads?list=${encodeURIComponent(stored.id)}`, saved: list.items.length, duplicates: list.duplicates, repeated: stored.repeated };
    });
  }
  if (action === "report" && method === "POST") {
    const read = readBugReport(body);
    if (!read.ok) return { status: 400, body: read };
    return withinLimit("report", accountId, deps, async () => {
      await deps.annotate(read.bugReport);
      return { ok: true };
    });
  }
  return { status: 404, body: { ok: false, code: "route" } };
}
