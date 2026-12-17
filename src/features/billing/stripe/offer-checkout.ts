import "server-only";

import type Stripe from "stripe";

import { paygCredits, type MonthlyPlan } from "@/features/billing/offer";
import { accountLocked } from "@/features/paywall/store";
import { db } from "@/platform/db/db";

import { checkoutTotalCents, feeCents, feePercent } from "./fee";
import { checkoutLocale, lookupPrice } from "./checkout";
import { PAYG_KIND, SUBSCRIPTION_KIND } from "./offer-events";
import { readSubscriptionState, stripeFromEnv } from "./offer-stripe";
import { returnUrls, suffix } from "./pack-checkout";
import { LIVE_SUBSCRIPTION_STATUSES, currentSubscription, prismaSubscriptionStore } from "./subscription-store";

export type CheckoutOffer = { kind: "plan"; plan: MonthlyPlan } | { kind: "payg"; amountUsd: number };

export type CheckoutNames = { fee: (percent: number) => string; credits: (credits: number) => string };

export type OfferCheckout =
  | { ok: true; url: string; sessionId: string; kind: "plan" | "payg"; credits: number; priceCents: number; totalCents: number; feeCents: number; feePercent: number; expiresAt: Date }
  | { ok: false; code: "chave" | "preco" | "sessao" | "assinatura" };

const PORTAL_APP = "openmapseo";

async function knownCustomer(stripe: Stripe, accountId: string): Promise<string | null> {
  const row = await db.stripeCustomer.findUnique({ where: { accountId }, select: { customerId: true } });
  if (!row) return null;
  try {
    const customer = await stripe.customers.retrieve(row.customerId);
    return "deleted" in customer && customer.deleted ? null : customer.id;
  } catch {
    return null;
  }
}

async function planPriceId(stripe: Stripe, plan: MonthlyPlan): Promise<string | null> {
  const list = await stripe.prices.list({ lookup_keys: [plan.id], active: true, limit: 10 });
  const recurring = list.data.filter((price) => price.recurring?.interval === "month");
  return lookupPrice(recurring, plan.id, plan.usdCents);
}

export async function hasLiveSubscription(accountId: string): Promise<boolean> {
  return (await db.billingSubscription.count({ where: { accountId, status: { in: [...LIVE_SUBSCRIPTION_STATUSES] } } })) > 0;
}

export async function createOfferCheckout(input: { offer: CheckoutOffer; accountId: string; base: string; names: CheckoutNames; locale?: string; email?: string; fromApp?: boolean }): Promise<OfferCheckout> {
  const stripe = stripeFromEnv();
  if (!stripe) return { ok: false, code: "chave" };
  const plan = input.offer.kind === "plan" ? input.offer.plan : null;
  if (plan && (await hasLiveSubscription(input.accountId))) return { ok: false, code: "assinatura" };
  const priceId = plan ? await planPriceId(stripe, plan) : null;
  if (plan && !priceId) return { ok: false, code: "preco" };
  const priceCents = plan ? plan.usdCents : input.offer.kind === "payg" ? input.offer.amountUsd * 100 : 0;
  const credits = plan ? plan.credits : input.offer.kind === "payg" ? paygCredits(input.offer.amountUsd) : 0;
  const percent = feePercent();
  const fee = feeCents(priceCents, percent);
  const customer = await knownCustomer(stripe, input.accountId);
  const language = checkoutLocale(input.locale);
  const meta = { accountId: input.accountId, ...(input.locale ? { locale: input.locale } : {}) };
  const urls = returnUrls(input.base, await accountLocked(input.accountId), input.fromApp ?? false);
  const feeLine = (recurring: boolean) =>
    fee > 0 ? [{ price_data: { currency: "usd", unit_amount: fee, product_data: { name: input.names.fee(percent) }, ...(recurring ? { recurring: { interval: "month" as const } } : {}) }, quantity: 1 }] : [];
  const shared = {
    client_reference_id: input.accountId,
    success_url: urls.successUrl,
    cancel_url: urls.cancelUrl,
    ...(customer ? { customer } : input.email ? { customer_email: input.email } : {}),
    ...(language ? { locale: language } : {}),
    adaptive_pricing: { enabled: false },
    integration_identifier: `openmapseo_offer_${suffix()}`,
  };
  const params: Stripe.Checkout.SessionCreateParams = plan
    ? {
        ...shared,
        mode: "subscription",
        metadata: { ...meta, kind: SUBSCRIPTION_KIND, planId: plan.id },
        subscription_data: { metadata: { ...meta, planId: plan.id, credits: String(plan.credits) } },
        line_items: [{ price: priceId!, quantity: 1 }, ...feeLine(true)],
      }
    : {
        ...shared,
        mode: "payment",
        metadata: { ...meta, kind: PAYG_KIND, amountUsd: String(priceCents / 100), credits: String(credits), feeCents: String(fee) },
        line_items: [{ price_data: { currency: "usd", unit_amount: priceCents, product_data: { name: input.names.credits(credits) } }, quantity: 1 }, ...feeLine(false)],
      };
  const session = await stripe.checkout.sessions.create(params);
  if (!session.url) return { ok: false, code: "sessao" };
  return {
    ok: true,
    url: session.url,
    sessionId: session.id,
    kind: plan ? "plan" : "payg",
    credits,
    priceCents,
    totalCents: checkoutTotalCents(priceCents, percent),
    feeCents: fee,
    feePercent: percent,
    expiresAt: new Date(session.expires_at * 1000),
  };
}

async function portalConfiguration(stripe: Stripe): Promise<string> {
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const found = list.data.find((item) => item.metadata?.app === PORTAL_APP);
  if (found) return found.id;
  const created = await stripe.billingPortal.configurations.create({
    metadata: { app: PORTAL_APP },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: { enabled: false },
      customer_update: { enabled: false },
    },
  });
  return created.id;
}

export type PortalResult = { ok: true; url: string } | { ok: false; code: "chave" | "cliente" };

export async function createPortalSession(accountId: string, returnUrl: string, locale?: string): Promise<PortalResult> {
  const stripe = stripeFromEnv();
  if (!stripe) return { ok: false, code: "chave" };
  const subscription = await currentSubscription(db, accountId);
  const customer = (await knownCustomer(stripe, accountId)) ?? subscription?.customerId ?? null;
  if (!customer) return { ok: false, code: "cliente" };
  const language = checkoutLocale(locale);
  const session = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl, configuration: await portalConfiguration(stripe), ...(language ? { locale: language } : {}) });
  return { ok: true, url: session.url };
}

export type CancelResult = { ok: true } | { ok: false; code: "chave" | "nada" };

export async function cancelSubscriptionAtPeriodEnd(accountId: string): Promise<CancelResult> {
  const stripe = stripeFromEnv();
  if (!stripe) return { ok: false, code: "chave" };
  const row = await db.billingSubscription.findFirst({ where: { accountId, status: { in: [...LIVE_SUBSCRIPTION_STATUSES] } }, orderBy: { createdAt: "desc" } });
  if (!row) return { ok: false, code: "nada" };
  await stripe.subscriptions.update(row.id, { cancel_at_period_end: true });
  const state = await readSubscriptionState(stripe, row.id);
  if (state) await prismaSubscriptionStore(db).save({ ...state, accountId: state.accountId || accountId });
  return { ok: true };
}
