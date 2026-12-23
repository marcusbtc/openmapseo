import "server-only";

import Stripe from "stripe";

import { stripeKeyFromEnv } from "./key";
import { metaOf, type InvoiceLine, type PaidInvoice, type SubscriptionState } from "./offer-events";
import type { ChargeFacts } from "./reversal";

export function stripeFromEnv(): Stripe | null {
  const key = stripeKeyFromEnv();
  return key.tipo === "pronta" ? new Stripe(key.chave) : null;
}

function idOf(value: string | { id: string } | null | undefined): string {
  if (!value) return "";
  return typeof value === "string" ? value : value.id;
}

export function subscriptionState(subscription: Stripe.Subscription): SubscriptionState {
  const meta = metaOf(subscription.metadata);
  const item = subscription.items.data.find((row) => metaOf(row.price.metadata).kind === "subscription") ?? subscription.items.data[0];
  const priceMeta = item ? metaOf(item.price.metadata) : {};
  const credits = Number(priceMeta.credits || meta.credits);
  return {
    id: subscription.id,
    accountId: meta.accountId ?? "",
    customerId: idOf(subscription.customer),
    status: subscription.status,
    cancelAtPeriodEnd: subscription.cancel_at_period_end || Boolean(subscription.cancel_at),
    currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
    planId: priceMeta.plan || item?.price.lookup_key || meta.planId || null,
    credits: Number.isSafeInteger(credits) && credits > 0 ? credits : null,
  };
}

export async function readSubscriptionState(stripe: Stripe, subscriptionId: string): Promise<SubscriptionState | null> {
  if (!subscriptionId) return null;
  return subscriptionState(await stripe.subscriptions.retrieve(subscriptionId));
}

async function invoiceLine(stripe: Stripe, line: Stripe.InvoiceLineItem): Promise<InvoiceLine> {
  const raw = line.pricing?.price_details?.price;
  const price = !raw ? null : typeof raw === "string" ? await stripe.prices.retrieve(raw) : raw;
  return { metadata: metaOf(price?.metadata), lookupKey: price?.lookup_key ?? null, quantity: line.quantity ?? 1, amount: line.amount };
}

export async function readPaidInvoice(stripe: Stripe, invoiceId: string): Promise<PaidInvoice | null> {
  if (!invoiceId) return null;
  const invoice = await stripe.invoices.retrieve(invoiceId);
  const details = invoice.parent?.subscription_details ?? null;
  const meta = metaOf(details?.metadata);
  const lines = await Promise.all(invoice.lines.data.map((line) => invoiceLine(stripe, line)));
  return {
    id: invoice.id ?? invoiceId,
    status: invoice.status ?? "",
    amountPaid: invoice.amount_paid,
    billingReason: invoice.billing_reason ?? "",
    subscriptionId: details ? idOf(details.subscription) || null : null,
    customerId: idOf(invoice.customer) || null,
    accountId: meta.accountId ?? "",
    locale: meta.locale ?? "",
    customerEmail: invoice.customer_email ?? "",
    lines,
  };
}

export async function readCharge(stripe: Stripe, chargeId: string): Promise<ChargeFacts | null> {
  if (!chargeId) return null;
  const charge = await stripe.charges.retrieve(chargeId);
  return { id: charge.id, amount: charge.amount, amountRefunded: charge.amount_refunded, paymentIntentId: idOf(charge.payment_intent) || null };
}

function invoiceAccount(invoice: Stripe.InvoicePayment["invoice"]): string {
  if (typeof invoice === "string" || "deleted" in invoice) return "";
  return metaOf(invoice.parent?.subscription_details?.metadata).accountId ?? "";
}

export async function purchaseIdsOfPayment(stripe: Stripe, paymentIntentId: string, accountExists: (accountId: string) => Promise<boolean>): Promise<string[]> {
  if (!paymentIntentId) return [];
  const [sessions, payments] = await Promise.all([
    stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 10 }),
    stripe.invoicePayments.list({ payment: { type: "payment_intent", payment_intent: paymentIntentId }, limit: 10, expand: ["data.invoice"] }),
  ]);
  const ours = sessions.data.map((session) => ({ id: session.id, accountId: metaOf(session.metadata).accountId || session.client_reference_id || "" })).filter((row) => row.accountId);
  const invoices = payments.data.map((payment) => ({ id: idOf(payment.invoice), accountId: invoiceAccount(payment.invoice) })).filter((row) => row.id);
  const kept = await Promise.all([...ours, ...invoices].map(async (row) => (!row.accountId || (await accountExists(row.accountId)) ? [row.id] : [])));
  return kept.flat();
}
