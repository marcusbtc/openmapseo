import { REFUND_REASONS, type RefundReason } from "@/features/gbp/ledger";
import { inPaidScope, runOfCharge } from "@/platform/hosted/paid-scope";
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
  giveBack: (credits: number, reason?: RefundReason) => Promise<number>;
  settle: () => Promise<void>;
};

export const logFailedRefund = (reference: string) => (error: unknown) => logError(error, { metodo: "REFUND", rota: "credits", tipo: "credits", tags: { reference } });

function paidWith(charge: Charge<Refusal>, charged: number): Paid & { giveBackTheRest: () => Promise<void> } {
  const reasons = new Set<RefundReason>(REFUND_REASONS);
  let left = charged;
  let settled = false;

  const giveBack = async (credits: number, wanted: RefundReason = "reembolso") => {
    const owed = Math.min(credits, left);
    if (owed <= 0) return 0;
    const reason = reasons.has(wanted) ? wanted : [...reasons][0];
    if (!reason) throw new Error("this charge was given back too many times");
    const before = runOfCharge(charge.reference)?.returned ?? 0;
    await charge.refund(owed, `${reason}:${charge.reference}`);
    reasons.delete(reason);
    left -= owed;
    const run = runOfCharge(charge.reference);
    return run ? run.returned - before : owed;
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
    giveBackTheRest: () => giveBack(left).then(() => undefined, logFailedRefund(charge.reference)),
  };
}

export function chargedWork<No extends Refusal, Refused extends { ok: boolean }, Outcome extends { ok: boolean }>(
  charge: Charge<No>,
  refused: (refusal: No) => Refused | Promise<Refused>,
  deliver: (paid: Paid) => Promise<Outcome>,
): Promise<Refused | Outcome> {
  return inPaidScope(() => bookAndDeliver(charge, refused, deliver));
}

async function bookAndDeliver<No extends Refusal, Refused extends { ok: boolean }, Outcome extends { ok: boolean }>(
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
