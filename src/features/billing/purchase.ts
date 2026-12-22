export type PurchaseView =
  | { state: "missing" }
  | { state: "pending"; balance: number }
  | { state: "unknown"; balance: number }
  | { state: "done"; credits: number; balance: number };

import { PAYWALL_PATH } from "@/features/paywall/rule";
import { sitePath } from "@/platform/public-site/links";

export const PURCHASE_PATH = "/app/purchase";

export type CheckoutOrigin = { locked: boolean; fromApp: boolean };

export function purchaseBack({ locked, fromApp }: CheckoutOrigin): string {
  if (locked) return PAYWALL_PATH;
  return fromApp ? PURCHASE_PATH : (sitePath("/pricing") ?? PURCHASE_PATH);
}

export function checkoutReturnUrls(base: string, origin: CheckoutOrigin): { successUrl: string; cancelUrl: string } {
  const query = `session={CHECKOUT_SESSION_ID}&at=${Date.now()}`;
  const success = origin.locked ? PAYWALL_PATH : PURCHASE_PATH;
  return { successUrl: `${base}${success}?${query}`, cancelUrl: `${base}${purchaseBack(origin)}?canceled=1` };
}

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
export const PENDING_WINDOW_MS = 10 * 60_000;

export function readSessionId(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && SESSION_ID.test(value) ? value : null;
}

export function readStartedAt(raw: string | string[] | undefined): number | null {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function purchaseReturnQuery(sessionId: string, startedAt: number | null): string {
  return `session=${encodeURIComponent(sessionId)}&at=${encodeURIComponent(String(startedAt ?? ""))}`;
}

export function purchaseView(input: {
  sessionId: string | null;
  accountId: string;
  credited: { accountId: string; credits: number } | null;
  balance: number;
  startedAt: number | null;
  now: number;
}): PurchaseView {
  if (!input.sessionId) return { state: "missing" };
  if (input.credited) {
    if (input.credited.accountId !== input.accountId) return { state: "unknown", balance: input.balance };
    return { state: "done", credits: input.credited.credits, balance: input.balance };
  }
  const fresh = input.startedAt !== null && input.now - input.startedAt < PENDING_WINDOW_MS;
  return fresh ? { state: "pending", balance: input.balance } : { state: "unknown", balance: input.balance };
}
