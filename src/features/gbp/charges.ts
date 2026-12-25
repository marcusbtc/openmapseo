import "server-only";

import type { Chargeable } from "@/features/billing/credits/source";
import { isBillingOn } from "@/features/billing/mode";
import type { ChargeReference, DirectReference } from "@/features/gbp/charge-kinds";
import { freeLookupOrder, hostedOrder, hostedReference, type Bought } from "@/features/gbp/hosted-order";
import { refundTarget } from "@/features/gbp/ledger";
import { quote, type PriceItem } from "@/features/gbp/prices";
import * as record from "@/features/gbp/record";
import { db } from "@/platform/db/db";
import { giveBackRun, payForRun, payWhenAsked, resumeRun } from "@/platform/hosted/runs";

export type Purchase = Bought & { again?: boolean };

export async function bookCharge(accountId: string, item: string, credits: number, reference: ChargeReference, charge: Chargeable, bought: Purchase): Promise<record.Spent> {
  const order = hostedOrder(accountId, bought, credits, reference);
  if (!order) return record.bookCharge(accountId, item, credits, reference, charge);
  const paid = await payForRun(order, { again: bought.again === true });
  return paid.ok ? paid : { ok: false, codigo: "insuficiente", balance: paid.balance, requested: credits };
}

export async function spendCredits<I extends PriceItem>(accountId: string, item: I, quantity: number, reference: DirectReference<I>, charge: Chargeable): Promise<record.Spent> {
  return bookCharge(accountId, item, quote(item, quantity), reference, charge, { item, quantity });
}

async function wasBookedHere(accountId: string, reference: string): Promise<boolean> {
  return (await db.creditMovement.count({ where: { accountId, reference } })) > 0;
}

export async function refundCharge(accountId: string, item: string, credits: number, refundReference: string): Promise<void> {
  if (credits <= 0) return;
  const { charge } = refundTarget(refundReference);
  if (isBillingOn() || (await wasBookedHere(accountId, charge))) return record.refundCharge(accountId, item, credits, refundReference);
  await giveBackRun(hostedReference(accountId, charge), credits, refundReference);
}

export function resumeCharge<T>(accountId: string, { reference, credits }: { reference: string; credits: number }, work: () => Promise<T>): Promise<T> {
  return isBillingOn() || credits <= 0 ? work() : resumeRun(hostedReference(accountId, reference), work);
}

export function askThenPay<I extends PriceItem, T>(accountId: string, item: I, reference: ChargeReference<I>, work: () => Promise<T>, short: (balance: number) => T): Promise<T> {
  return payWhenAsked(hostedOrder(accountId, { item, quantity: 1 }, quote(item), reference), work, short);
}

export function withFreeLookup<T>(work: () => Promise<T>): Promise<T> {
  return payWhenAsked(freeLookupOrder(), work, (_, done) => done);
}

export function connectProfile(...order: Parameters<typeof record.connectProfile>): Promise<record.ConnectResult> {
  return withFreeLookup(() => record.connectProfile(...order));
}
