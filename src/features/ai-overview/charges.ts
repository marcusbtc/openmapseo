import { shareCredits, sharesOf } from "@/features/billing/credits/share";
import { CURRENT_PRICE, quote, type PriceItem } from "@/features/gbp/prices";

import { AI_ENGINES, ENGINE_PRICE_ITEM, type MotorIa } from "./read";

export function enginePrices(): Record<MotorIa, number> {
  const prices = {} as Record<MotorIa, number>;
  for (const engine of AI_ENGINES) prices[engine] = CURRENT_PRICE[ENGINE_PRICE_ITEM[engine]];
  return prices;
}

export type PriceGroup = { item: PriceItem; quantity: number };

export type Debit = (accountId: string, item: PriceItem, quantity: number, reference: string) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;

export type Refund = (accountId: string, credits: number, reference: string, item: PriceItem) => Promise<void>;

export type GroupCharge = { item: PriceItem; reference: string; charged: number };

export function priceGroups(units: number, engines: readonly MotorIa[]): PriceGroup[] {
  if (units <= 0) return [];
  const counts = new Map<PriceItem, number>();
  for (const motor of engines) counts.set(ENGINE_PRICE_ITEM[motor], (counts.get(ENGINE_PRICE_ITEM[motor]) ?? 0) + units);
  return [...counts].map(([item, quantity]) => ({ item, quantity }));
}

export function groupsCost(groups: readonly PriceGroup[]): number {
  return groups.reduce((sum, group) => sum + quote(group.item, group.quantity), 0);
}

export function groupReference(base: string, item: PriceItem): string {
  return item === "visaoIaBusca" ? base : `${base}:${item}`;
}

export async function chargeGroups(
  accountId: string,
  groups: readonly PriceGroup[],
  reference: string,
  deps: { debitar: Debit; refund: Refund },
): Promise<{ ok: true; charges: GroupCharge[] } | { ok: false; saldo: number }> {
  const charges: GroupCharge[] = [];
  for (const group of groups) {
    const ref = groupReference(reference, group.item);
    const debit = await deps.debitar(accountId, group.item, group.quantity, ref);
    if (!debit.ok) {
      for (const done of charges) if (done.charged > 0) await deps.refund(accountId, done.charged, `reembolso-saldo:${done.reference}`, done.item);
      return { ok: false, saldo: debit.saldo };
    }
    charges.push({ item: group.item, reference: ref, charged: debit.charged });
  }
  return { ok: true, charges };
}

export type Piece = { item: PriceItem; ok: boolean };

export type Settled = { shares: number[]; kept: Array<{ charge: GroupCharge; credits: number }> };

export async function settlePieces(accountId: string, charges: readonly GroupCharge[], pieces: readonly Piece[], refund: Refund): Promise<Settled> {
  const shares = new Array<number>(pieces.length).fill(0);
  const kept: Settled["kept"] = [];
  for (const charge of charges) {
    const indexes = pieces.flatMap((piece, index) => (piece.item === charge.item ? [index] : []));
    const split = shareCredits(charge.charged, indexes.length);
    const back = sharesOf(split, (i) => !pieces[indexes[i]!]!.ok);
    indexes.forEach((pieceIndex, i) => (shares[pieceIndex] = pieces[pieceIndex]!.ok ? (split[i] ?? 0) : 0));
    if (back > 0) await refund(accountId, back, `reembolso:${charge.reference}`, charge.item);
    kept.push({ charge, credits: charge.charged - back });
  }
  return { shares, kept };
}

export async function refundKept(accountId: string, settled: Settled, refund: Refund): Promise<void> {
  for (const { charge, credits } of settled.kept) if (credits > 0) await refund(accountId, credits, `reembolso-gravar:${charge.reference}`, charge.item);
}

export function keptTotal(settled: Settled): number {
  return settled.kept.reduce((sum, k) => sum + k.credits, 0);
}
