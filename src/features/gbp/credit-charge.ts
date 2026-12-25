import "server-only";

import type { Chargeable } from "@/features/billing/credits/source";
import type { ChargeReference } from "@/features/gbp/charge-kinds";
import type { Charge } from "@/features/gbp/charged-work";
import { bookCharge, refundCharge } from "@/features/gbp/charges";
import { closeRun } from "@/features/gbp/open-runs";
import { quote, type PriceItem } from "@/features/gbp/prices";
import { db } from "@/platform/db/db";

type Order<I extends PriceItem> = Chargeable & { accountId: string; item: I; quantity?: number; reference: ChargeReference<I> };
type ShortBalance = { ok: false; code: "balance"; balance: number };
type AlreadyPaid = { ok: false; code: "repeat" };

function chargeFor<I extends PriceItem>({ accountId, item, quantity = 1, reference, source }: Order<I>, again: boolean): Charge<ShortBalance> {
  return {
    reference,
    async book() {
      const spent = await bookCharge(accountId, item, quote(item, quantity), reference, { source }, { item, quantity, again });
      return spent.ok ? { ok: true, charged: spent.charged } : { ok: false, code: "balance", balance: spent.balance };
    },
    refund: (credits, refundReference) => refundCharge(accountId, item, credits, refundReference),
    close: () => closeRun(db, accountId, reference),
  };
}

export function repeatableCharge<I extends PriceItem>(order: Order<I>): Charge<ShortBalance> {
  return chargeFor(order, true);
}

export function creditCharge<I extends PriceItem>(order: Order<I>): Charge<ShortBalance | AlreadyPaid> {
  const charge = chargeFor(order, false);
  return {
    ...charge,
    async book() {
      const booked = await charge.book();
      const paidBefore = booked.ok && booked.charged === 0 && quote(order.item, order.quantity) > 0;
      return paidBefore ? { ok: false, code: "repeat" } : booked;
    },
  };
}
