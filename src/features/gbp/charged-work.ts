import { REFUND_REASONS, type RefundReason } from "@/features/gbp/ledger";
import { logError } from "@/platform/observability/errors";

type Refusal = { ok: false };

export type Charge<No extends Refusal> = {
  reference: string;
  book: () => Promise<{ ok: true; charged: number } | No>;
  refund: (credits: number, refundReference: string) => Promise<void>;
  close?: () => Promise<void>;
};

export type Paid = {
  charged: number;
  giveBack: (credits: number, reason?: RefundReason) => Promise<void>;
  settle: () => Promise<void>;
};

export const logFailedRefund = (reference: string) => (error: unknown) => logError(error, { metodo: "REFUND", rota: "credits", tipo: "credits", tags: { reference } });

function paidWith(charge: Charge<Refusal>, charged: number): Paid & { giveBackTheRest: () => Promise<void> } {
  const reasons = new Set<RefundReason>(REFUND_REASONS);
  let left = charged;
  let settled = false;

  const giveBack = async (credits: number, wanted: RefundReason = "reembolso") => {
    const owed = Math.min(credits, left);
    if (owed <= 0) return;
    const reason = reasons.has(wanted) ? wanted : [...reasons][0];
    if (!reason) throw new Error("this charge was given back too many times");
    await charge.refund(owed, `${reason}:${charge.reference}`);
    reasons.delete(reason);
    left -= owed;
  };

  return {
    charged,
    giveBack,
    async settle() {
      if (settled) return;
      await charge.close?.();
      settled = true;
      left = 0;
    },
    giveBackTheRest: () => giveBack(left).catch(logFailedRefund(charge.reference)),
  };
}

export async function chargedWork<No extends Refusal, Refused extends { ok: boolean }, Outcome extends { ok: boolean }>(
  charge: Charge<No>,
  refused: (refusal: No) => Refused | Promise<Refused>,
  deliver: (paid: Paid) => Promise<Outcome>,
): Promise<Refused | Outcome> {
  const booked = await charge.book();
  if (!booked.ok) return refused(booked);
  const { giveBackTheRest, ...paid } = paidWith(charge, booked.charged);
  let outcome: Outcome;
  try {
    outcome = await deliver(paid);
    if (outcome.ok) await paid.settle();
  } catch (error) {
    await giveBackTheRest();
    throw error;
  }
  if (!outcome.ok) await giveBackTheRest();
  return outcome;
}
