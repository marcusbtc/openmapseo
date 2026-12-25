import { shareCredits, sharesOf } from "@/features/billing/credits/share";
import { chargedWork, type Paid } from "@/features/gbp/charged-work";
import { quote, rateFor, type PriceItem } from "@/features/gbp/prices";

import { AI_ENGINES, ENGINE_PRICE_ITEM, type MotorIa } from "./read";

export function enginePrices(): Record<MotorIa, number> {
  const prices = {} as Record<MotorIa, number>;
  for (const engine of AI_ENGINES) prices[engine] = rateFor(ENGINE_PRICE_ITEM[engine]);
  return prices;
}

export type PriceGroup = { item: PriceItem; quantity: number };

export type AiReference = `visao-ia:${string}` | `ai-grid:${string}`;

export type Debit = (accountId: string, item: PriceItem, quantity: number, reference: AiReference) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;

export type Refund = (accountId: string, credits: number, reference: string, item: PriceItem) => Promise<void>;

export type PaidGroup = Paid & { item: PriceItem };

export function priceGroups(units: number, engines: readonly MotorIa[]): PriceGroup[] {
  if (units <= 0) return [];
  const counts = new Map<PriceItem, number>();
  for (const motor of engines) counts.set(ENGINE_PRICE_ITEM[motor], (counts.get(ENGINE_PRICE_ITEM[motor]) ?? 0) + units);
  return [...counts].map(([item, quantity]) => ({ item, quantity }));
}

export function groupsCost(groups: readonly PriceGroup[]): number {
  return groups.reduce((sum, group) => sum + quote(group.item, group.quantity), 0);
}

export function groupReference(base: AiReference, item: PriceItem): AiReference {
  return item === "visaoIaBusca" ? base : `${base}:${item}`;
}

export function chargedGroups<Refused extends { ok: boolean }, Outcome extends { ok: boolean }>(
  { accountId, groups, reference }: { accountId: string; groups: readonly PriceGroup[]; reference: AiReference },
  deps: { debitar: Debit; refund: Refund },
  refused: (balance: number) => Refused,
  deliver: (paid: readonly PaidGroup[]) => Promise<Outcome>,
): Promise<Refused | Outcome> {
  const chargeFrom = (index: number, paid: readonly PaidGroup[]): Promise<Refused | Outcome> => {
    const group = groups[index];
    if (!group) return deliver(paid);
    const { item, quantity } = group;
    const part = groupReference(reference, item);
    return chargedWork(
      { reference: part, book: () => deps.debitar(accountId, item, quantity, part), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference, item) },
      async ({ saldo }) => {
        for (const earlier of paid) await earlier.giveBack(earlier.charged, "reembolso-saldo");
        return refused(saldo);
      },
      (work) => chargeFrom(index + 1, [...paid, { ...work, item }]),
    );
  };
  return chargeFrom(0, []);
}

export type Piece = { item: PriceItem; ok: boolean };

export type Settled = { shares: number[]; kept: Array<{ group: PaidGroup; credits: number }> };

export async function settlePieces(groups: readonly PaidGroup[], pieces: readonly Piece[]): Promise<Settled> {
  const shares = new Array<number>(pieces.length).fill(0);
  const kept: Settled["kept"] = [];
  for (const group of groups) {
    const indexes = pieces.flatMap((piece, index) => (piece.item === group.item ? [index] : []));
    const split = shareCredits(group.charged, indexes.length);
    const back = sharesOf(split, (i) => !pieces[indexes[i]!]!.ok);
    indexes.forEach((pieceIndex, i) => (shares[pieceIndex] = pieces[pieceIndex]!.ok ? (split[i] ?? 0) : 0));
    await group.giveBack(back);
    kept.push({ group, credits: group.charged - back });
  }
  return { shares, kept };
}

export async function refundKept(settled: Settled): Promise<void> {
  for (const { group, credits } of settled.kept) await group.giveBack(credits, "reembolso-gravar");
}

export function keptTotal(settled: Settled): number {
  return settled.kept.reduce((sum, k) => sum + k.credits, 0);
}
