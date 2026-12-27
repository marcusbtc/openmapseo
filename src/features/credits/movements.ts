export const REVERSAL_MOVEMENT = "reversal";

export const REVERSAL_ITEMS = ["stripe_refund", "stripe_dispute", "stripe_dispute_won"] as const;

export const PAYG_ITEM = "payg";

const MONTHLY_PLAN_ITEMS: readonly string[] = ["omseo_sub_1250_monthly", "omseo_sub_4000_monthly", "omseo_sub_10000_monthly"];

const PACK_ITEMS: readonly string[] = ["opengbp_credits_350", "opengbp_credits_1250", "opengbp_credits_4000", "opengbp_credits_10000"];

export type TopUpKind = "monthlyPlan" | "payAsYouGo" | "creditPack";

export function topUpKind(item: string): TopUpKind {
  if (MONTHLY_PLAN_ITEMS.includes(item)) return "monthlyPlan";
  return item === PAYG_ITEM ? "payAsYouGo" : "creditPack";
}

export function topUpItemName(item: string): string {
  return item === PAYG_ITEM || MONTHLY_PLAN_ITEMS.includes(item) || PACK_ITEMS.includes(item) ? item : "creditPack";
}
