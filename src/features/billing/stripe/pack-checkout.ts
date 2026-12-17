import "server-only";

import { randomInt } from "node:crypto";

import Stripe from "stripe";

import { checkoutSessionRequest, lookupPrice } from "@/features/billing/stripe/checkout";
import { checkoutTotalCents, feeCents, feePercent } from "@/features/billing/stripe/fee";
import { stripeKeyFromEnv } from "@/features/billing/stripe/key";
import type { ApprovedPack } from "@/features/gbp/prices";
import { checkoutReturnUrls } from "@/features/billing/purchase";
import { accountLocked } from "@/features/paywall/store";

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

export async function createPackCheckout(input: { pack: ApprovedPack; accountId: string; base: string; feeName: (percent: number) => string; locale?: string; email?: string }): Promise<PackCheckout> {
  const key = stripeKeyFromEnv();
  if (key.tipo !== "pronta") return { ok: false, code: "chave" };
  const stripe = new Stripe(key.chave);
  const list = await stripe.prices.list({ lookup_keys: [input.pack.id], active: true, limit: 10, expand: ["data.product"] });
  const priceId = lookupPrice(list.data, input.pack.id, input.pack.usdCents);
  if (!priceId) return { ok: false, code: "preco" };
  const percent = feePercent();
  const fee = feeCents(input.pack.usdCents, percent);
  const session = await stripe.checkout.sessions.create(
    checkoutSessionRequest({
      pacote: input.pack,
      priceId,
      accountId: input.accountId,
      ...returnUrls(input.base, await accountLocked(input.accountId)),
      sufixo: suffix(),
      fee: { cents: fee, name: input.feeName(percent) },
      locale: input.locale,
      email: input.email,
    }),
  );
  if (!session.url) return { ok: false, code: "sessao" };
  return { ok: true, url: session.url, sessionId: session.id, totalCents: checkoutTotalCents(input.pack.usdCents, percent), feeCents: fee, feePercent: percent, expiresAt: new Date(session.expires_at * 1000) };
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
