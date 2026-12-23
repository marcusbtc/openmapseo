import { PAYG_ITEM, readPaygAmount } from "@/features/billing/offer";

import { cancellable } from "./cancel-plans";
import { creditAndNotify, creditCheckout, metadataCredits, type CreditedHook, type CreditResult, type CreditStore } from "./credit";
import { feeCents } from "./fee";
import { handleReversal, REVERSAL_EVENTS, type ReversalDeps } from "./reversal";

type Meta = Record<string, string>;

export const SUBSCRIPTION_KIND = "subscription";
export const PAYG_KIND = "payg";

const SESSION_PAID = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);
const SUBSCRIPTION_CHANGED = new Set(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"]);
const CREDITED_REASONS = new Set(["subscription_create", "subscription_cycle"]);

export type InvoiceLine = { metadata: Meta; lookupKey: string | null; quantity: number; amount: number };

export type PaidInvoice = {
  id: string;
  status: string;
  amountPaid: number;
  billingReason: string;
  subscriptionId: string | null;
  customerId: string | null;
  accountId: string;
  locale: string;
  customerEmail: string;
  lines: InvoiceLine[];
};

export type SubscriptionState = {
  id: string;
  accountId: string;
  customerId: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
  planId: string | null;
  credits: number | null;
};

export type SubscriptionStore = {
  save(state: SubscriptionState & { checkoutSessionId?: string | null; firstInvoiceId?: string | null }): Promise<void>;
  saveCustomer(accountId: string, customerId: string): Promise<void>;
  accountExists(accountId: string): Promise<boolean>;
};

export type OfferDeps = {
  store: CreditStore;
  subscriptions: SubscriptionStore;
  session: (sessionId: string) => Promise<unknown>;
  invoice: (invoiceId: string) => Promise<PaidInvoice | null>;
  subscription: (subscriptionId: string) => Promise<SubscriptionState | null>;
  cancelPlan: (subscriptionId: string) => Promise<void>;
  percent: number;
  onCredited?: CreditedHook;
  reversals: ReversalDeps;
};

function object(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function idOf(value: unknown): string {
  return typeof value === "string" ? value : text(object(value)?.id);
}

export function metaOf(value: unknown): Meta {
  const raw = object(value);
  if (!raw) return {};
  const output: Meta = {};
  for (const [key, item] of Object.entries(raw)) {
    if (typeof item === "string") output[key] = item;
  }
  return output;
}

export type PaygSession = { sessionId: string; paymentStatus: string; accountId: string; paidCents: number; metadata: Meta; locale: string; customerEmail: string };

type Skip = { tipo: "ignorar" } | { tipo: "recusar"; motivo: "pacote" | "valor" | "conta" | "metadata" };

export function decidePaygCredit(session: PaygSession, percent: number): Skip | { tipo: "creditar"; credits: number; accountId: string; amountCents: number } {
  if (session.paymentStatus !== "paid") return { tipo: "ignorar" };
  if (!session.accountId) return { tipo: "recusar", motivo: "conta" };
  const amountUsd = readPaygAmount(session.metadata.amountUsd);
  if (amountUsd === null) return { tipo: "recusar", motivo: "valor" };
  const credits = metadataCredits({ credits: session.metadata.credits ?? "" }, {});
  if (!credits) return { tipo: "recusar", motivo: "metadata" };
  const cents = amountUsd * 100;
  const statedFee = /^[0-9]{1,7}$/.test(session.metadata.feeCents ?? "") ? Number(session.metadata.feeCents) : null;
  const accepted = [cents, cents + feeCents(cents, percent), ...(statedFee === null ? [] : [cents + statedFee])];
  if (!accepted.includes(session.paidCents)) return { tipo: "recusar", motivo: "valor" };
  return { tipo: "creditar", credits, accountId: session.accountId, amountCents: cents };
}

export function decideInvoiceCredit(invoice: PaidInvoice): Skip | { tipo: "creditar"; credits: number; accountId: string; planId: string } {
  if (invoice.status !== "paid" || !invoice.subscriptionId) return { tipo: "ignorar" };
  if (!CREDITED_REASONS.has(invoice.billingReason)) return { tipo: "ignorar" };
  if (!invoice.accountId) return { tipo: "recusar", motivo: "conta" };
  const line = invoice.lines.find((item) => item.metadata.kind === SUBSCRIPTION_KIND && item.amount > 0);
  if (!line) return { tipo: "recusar", motivo: "pacote" };
  const perUnit = metadataCredits(line.metadata, {});
  if (!perUnit || !Number.isSafeInteger(line.quantity) || line.quantity < 1) return { tipo: "recusar", motivo: "metadata" };
  return { tipo: "creditar", credits: perUnit * line.quantity, accountId: invoice.accountId, planId: line.metadata.plan || line.lookupKey || SUBSCRIPTION_KIND };
}

export async function creditInvoice(deps: OfferDeps, eventId: string, invoiceId: string): Promise<CreditResult> {
  const invoice = await deps.invoice(invoiceId);
  if (!invoice) return { tipo: "recusado", motivo: "metadata" };
  const decision = decideInvoiceCredit(invoice);
  if (decision.tipo === "ignorar") return { tipo: "ignorado" };
  if (decision.tipo === "recusar") return { tipo: "recusado", motivo: decision.motivo };
  return creditAndNotify(
    deps.store,
    { accountId: decision.accountId, eventId, sessionId: invoice.id, packId: decision.planId, credits: decision.credits, cents: invoice.amountPaid, locale: invoice.locale, customerEmail: invoice.customerEmail },
    `stripe:${invoice.id}`,
    deps.onCredited,
  );
}

async function refreshSubscription(deps: OfferDeps, subscriptionId: string, extra: { checkoutSessionId?: string | null; firstInvoiceId?: string | null; accountId?: string } = {}): Promise<SubscriptionState | null> {
  const state = await deps.subscription(subscriptionId);
  if (!state) return null;
  const accountId = state.accountId || extra.accountId || "";
  if (!accountId) return state;
  if (!(await deps.subscriptions.accountExists(accountId))) {
    if (cancellable(state.status)) {
      await deps.cancelPlan(state.id);
      console.warn("[billing] plan of a deleted account canceled", state.id);
    }
    return state;
  }
  await deps.subscriptions.save({ ...state, accountId, checkoutSessionId: extra.checkoutSessionId, firstInvoiceId: extra.firstInvoiceId });
  if (state.customerId) await deps.subscriptions.saveCustomer(accountId, state.customerId);
  return state;
}

async function subscriptionSession(deps: OfferDeps, eventId: string, session: Record<string, unknown>): Promise<CreditResult> {
  const meta = metaOf(session.metadata);
  const accountId = meta.accountId || text(session.client_reference_id);
  if (!accountId) return { tipo: "recusado", motivo: "conta" };
  const subscriptionId = idOf(session.subscription);
  const invoiceId = idOf(session.invoice);
  if (subscriptionId) await refreshSubscription(deps, subscriptionId, { checkoutSessionId: text(session.id) || null, firstInvoiceId: invoiceId || null, accountId });
  if (!invoiceId) return { tipo: "ignorado" };
  return creditInvoice(deps, eventId, invoiceId);
}

async function paygSession(deps: OfferDeps, eventId: string, session: Record<string, unknown>): Promise<CreditResult> {
  const meta = metaOf(session.metadata);
  const parsed: PaygSession = {
    sessionId: text(session.id),
    paymentStatus: text(session.payment_status),
    accountId: meta.accountId || text(session.client_reference_id),
    paidCents: typeof session.amount_total === "number" ? session.amount_total : Number.NaN,
    metadata: meta,
    locale: meta.locale || text(session.locale),
    customerEmail: text(object(session.customer_details)?.email) || text(session.customer_email),
  };
  const decision = decidePaygCredit(parsed, deps.percent);
  if (decision.tipo === "ignorar") return { tipo: "ignorado" };
  if (decision.tipo === "recusar") return { tipo: "recusado", motivo: decision.motivo };
  const customerId = idOf(session.customer);
  if (customerId) await deps.subscriptions.saveCustomer(decision.accountId, customerId);
  return creditAndNotify(
    deps.store,
    { accountId: decision.accountId, eventId, sessionId: parsed.sessionId, packId: PAYG_ITEM, credits: decision.credits, cents: parsed.paidCents, locale: parsed.locale, customerEmail: parsed.customerEmail },
    `stripe:${eventId}`,
    deps.onCredited,
  );
}

export async function handleStripeEvent(deps: OfferDeps, event: unknown): Promise<CreditResult> {
  const box = object(event);
  const name = text(box?.type);
  const eventId = text(box?.id);
  const target = object(object(box?.data)?.object);
  if (!box || !target || !eventId) return { tipo: "ignorado" };
  if (SESSION_PAID.has(name)) {
    if (target.mode === "subscription") return subscriptionSession(deps, eventId, target);
    if (metaOf(target.metadata).kind === PAYG_KIND) return paygSession(deps, eventId, target);
    return creditCheckout(deps.store, event, deps.session, deps.percent, deps.onCredited);
  }
  if (name === "invoice.paid") {
    const subscriptionId = idOf(object(object(target.parent)?.subscription_details)?.subscription) || idOf(target.subscription);
    if (subscriptionId) await refreshSubscription(deps, subscriptionId);
    return creditInvoice(deps, eventId, text(target.id));
  }
  if (REVERSAL_EVENTS.has(name)) return handleReversal(deps.reversals, name, eventId, target);
  if (SUBSCRIPTION_CHANGED.has(name)) {
    await refreshSubscription(deps, text(target.id));
    return { tipo: "ignorado" };
  }
  return { tipo: "ignorado" };
}
