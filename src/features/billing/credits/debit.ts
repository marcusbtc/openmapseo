import { decideSpend } from "@/features/gbp/ledger";
import { quote } from "@/features/gbp/prices";

export function leadsSearchCost(): number {
  return quote("leads");
}

export const INITIAL_BALANCE = 350;

export type SearchDebit =
  | { ok: true; saldo: number; custo: number; repetido: boolean }
  | { ok: false; erro: "saldo_insuficiente"; saldo: number; custo: number };

export function debitSearch(balance: number, alreadyCharged: boolean, cost: number = leadsSearchCost()): SearchDebit {
  const decision = decideSpend({ balance: balance, referenceExists: alreadyCharged, credits: cost });
  if (decision.kind === "ja_lancado") return { ok: true, saldo: decision.balance, custo: 0, repetido: true };
  if (decision.kind === "insuficiente") {
    return { ok: false, erro: "saldo_insuficiente", saldo: decision.balance, custo: cost };
  }
  return { ok: true, saldo: decision.balanceAfter, custo: cost, repetido: false };
}
