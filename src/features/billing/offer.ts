import { credits, type Credits } from "@/features/gbp/money";

export type MonthlyPlan = { id: string; usdCents: number; credits: Credits };

export const MONTHLY_PLANS: readonly MonthlyPlan[] = [
  { id: "omseo_sub_1250_monthly", usdCents: 2000, credits: credits(1250) },
  { id: "omseo_sub_4000_monthly", usdCents: 5000, credits: credits(4000) },
  { id: "omseo_sub_10000_monthly", usdCents: 10000, credits: credits(10000) },
];

export const PAY_AS_YOU_GO = {
  id: "payg",
  minUsd: 10,
  maxUsd: 1000,
  rate: { usdCents: 2000, credits: 1250 },
} as const;

export const PAYG_ITEM = "payg";

export function planById(id: string): MonthlyPlan | null {
  return MONTHLY_PLANS.find((plan) => plan.id === id) ?? null;
}

export function paygCredits(amountUsd: number): number {
  return Math.floor((amountUsd * 100 * PAY_AS_YOU_GO.rate.credits) / PAY_AS_YOU_GO.rate.usdCents);
}

export function paygCreditPriceUsd(): number {
  return PAY_AS_YOU_GO.rate.usdCents / 100 / PAY_AS_YOU_GO.rate.credits;
}

export function readPaygAmount(raw: unknown): number | null {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^[0-9]{1,6}$/.test(text)) return null;
  const amount = Number(text);
  if (amount < PAY_AS_YOU_GO.minUsd || amount > PAY_AS_YOU_GO.maxUsd) return null;
  return amount;
}

export type OfferChoice = { kind: "plan"; plan: MonthlyPlan } | { kind: "payg" };

export function chosenOffer(value: string | null | undefined): OfferChoice | null {
  if (!value) return null;
  if (value === PAY_AS_YOU_GO.id) return { kind: "payg" };
  const plan = planById(value);
  return plan ? { kind: "plan", plan } : null;
}
