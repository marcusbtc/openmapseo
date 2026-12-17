export type SpendDecision =
  | { kind: "ja_lancado"; balance: number }
  | { kind: "insuficiente"; balance: number; requested: number }
  | { kind: "lancar"; balance: number; balanceAfter: number; credits: number };

export function decideSpend(input: { balance: number; referenceExists: boolean; credits: number; held?: boolean }): SpendDecision {
  if (input.referenceExists) return { kind: "ja_lancado", balance: input.balance };
  if (input.credits > input.balance || (input.held && input.credits > 0)) return { kind: "insuficiente", balance: input.balance, requested: input.credits };
  return { kind: "lancar", balance: input.balance, balanceAfter: input.balance - input.credits, credits: input.credits };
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
