import "server-only";

import { randomInt } from "node:crypto";

import Stripe from "stripe";

import { stripeKeyFromEnv } from "@/features/billing/stripe/key";
import { checkoutReturnUrls } from "@/features/billing/purchase";

export function suffix(): string {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  let output = "";
  for (let i = 0; i < 8; i++) output += letters[randomInt(letters.length)];
  return output;
}

export type PackCheckout = { ok: true; url: string; sessionId: string; totalCents: number; feeCents: number; feePercent: number; expiresAt: Date } | { ok: false; code: "chave" | "preco" | "sessao" };

export function returnUrls(base: string, locked: boolean, fromApp = false): { successUrl: string; cancelUrl: string } {
  return checkoutReturnUrls(base, { locked, fromApp });
}

export type CheckoutState = { ok: true; status: "open" | "complete" | "expired"; paid: boolean; accountId: string | null; expiresAt: Date } | { ok: false; code: "chave" | "sessao" };

export async function readPackCheckout(sessionId: string): Promise<CheckoutState> {
  const key = stripeKeyFromEnv();
  if (key.tipo !== "pronta") return { ok: false, code: "chave" };
  try {
    const session = await new Stripe(key.chave).checkout.sessions.retrieve(sessionId);
    const status: "open" | "complete" | "expired" = session.status === "complete" ? "complete" : session.status === "expired" ? "expired" : "open";
    return { ok: true, status, paid: session.payment_status === "paid", accountId: session.metadata?.accountId ?? session.client_reference_id ?? null, expiresAt: new Date(session.expires_at * 1000) };
  } catch {
    return { ok: false, code: "sessao" };
  }
}
