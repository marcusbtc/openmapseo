export type SpendDecision =
  | { kind: "ja_lancado"; balance: number }
  | { kind: "insuficiente"; balance: number; requested: number }
  | { kind: "lancar"; balance: number; balanceAfter: number; credits: number };

export function decideSpend(input: { balance: number; referenceExists: boolean; credits: number; held?: boolean }): SpendDecision {
  if (input.referenceExists) return { kind: "ja_lancado", balance: input.balance };
  if (input.credits > input.balance || (input.held && input.credits > 0)) return { kind: "insuficiente", balance: input.balance, requested: input.credits };
  return { kind: "lancar", balance: input.balance, balanceAfter: input.balance - input.credits, credits: input.credits };
}

export const REFUND_REASONS = ["reembolso", "reembolso-gravar", "reembolso-saldo"] as const;

export type RefundReason = (typeof REFUND_REASONS)[number];

export type LedgerEntry = { reference: string; credits: number };

export type ChargeState = { open: boolean; left: number; latest: string; next: string };

function attemptReference(reference: string, attempt: number): string {
  return attempt <= 1 ? reference : `${reference}#${attempt}`;
}

function attemptNumber(reference: string, entryReference: string): number | null {
  if (entryReference === reference) return 1;
  if (!entryReference.startsWith(`${reference}#`)) return null;
  const suffix = entryReference.slice(reference.length + 1);
  return /^[1-9][0-9]*$/.test(suffix) && suffix !== "1" ? Number(suffix) : null;
}

export function refundTarget(refundReference: string): { reason: RefundReason; charge: string } {
  const reason = REFUND_REASONS.find((r) => refundReference.startsWith(`${r}:`));
  if (!reason) throw new TypeError("refund reference");
  return { reason, charge: refundReference.slice(reason.length + 1) };
}

export function chargeState(reference: string, entries: readonly LedgerEntry[]): ChargeState {
  const debited = new Map<number, number>();
  const refunded = new Map<number, number>();
  for (const entry of entries) {
    const reason = REFUND_REASONS.find((r) => entry.reference.startsWith(`${r}:`));
    const attempt = attemptNumber(reference, reason ? entry.reference.slice(reason.length + 1) : entry.reference);
    if (attempt === null) continue;
    const book = reason ? refunded : debited;
    book.set(attempt, (book.get(attempt) ?? 0) + Math.abs(entry.credits));
  }
  const latest = Math.max(0, ...debited.keys(), ...refunded.keys());
  const left = Math.max(0, (debited.get(latest) ?? 0) - (refunded.get(latest) ?? 0));
  const open = left > 0;
  return { open, left, latest: attemptReference(reference, latest), next: attemptReference(reference, open ? latest : latest + 1) };
}

export type TopUpDecision =
  | { kind: "ausente" }
  | { kind: "ja_confirmada"; balance: number }
  | { kind: "confirmar"; balanceAfter: number; credits: number };

export function decideTopUp(input: {
  exists: boolean;
  confirmed: boolean;
  balance: number;
  credits: number;
}): TopUpDecision {
  if (!input.exists) return { kind: "ausente" };
  if (input.confirmed) return { kind: "ja_confirmada", balance: input.balance };
  return { kind: "confirmar", balanceAfter: input.balance + input.credits, credits: input.credits };
}

export const LOCK_BALANCE_ROW = { balance: { increment: 0 } } as const;
