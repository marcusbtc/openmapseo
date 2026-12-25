import "server-only";

import { leavesOpenRun, type ChargeReference } from "@/features/gbp/charge-kinds";
import type { Charge } from "@/features/gbp/charged-work";
import { closeRun } from "@/features/gbp/open-runs";
import { quote, type PriceItem } from "@/features/gbp/prices";
import { bookCharge, refundCharge } from "@/features/gbp/record";
import { db } from "@/platform/db/db";

export type CreditRefusal = { ok: false; code: "balance"; balance: number } | { ok: false; code: "repeat" };

type Order<I extends PriceItem> = { accountId: string; item: I; quantity?: number; reference: ChargeReference<I>; repeatsForFree?: boolean };

export function creditCharge<I extends PriceItem>({ accountId, item, quantity = 1, reference, repeatsForFree = false }: Order<I>): Charge<CreditRefusal> {
  return {
    reference,
    async book() {
      const price = quote(item, quantity);
      const spent = await bookCharge(accountId, item, price, reference);
      if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance };
      if (spent.charged === 0 && price > 0 && !repeatsForFree) return { ok: false, code: "repeat" };
      return { ok: true, charged: spent.charged };
    },
    refund: (credits, refundReference) => refundCharge(accountId, item, credits, refundReference),
    ...(leavesOpenRun(reference) ? { close: () => closeRun(db, accountId, reference) } : {}),
  };
}
