import "server-only";

import { PRICE_NAMES } from "@/features/account-api/price-names";
import { isBillingOn } from "@/platform/credits/mode";
import { CHARGED_AS, kindOf } from "@/features/gbp/charge-kinds";
import type { PriceItem } from "@/features/gbp/prices";
import { randomToken, sha256 } from "@/platform/crypto/crypto";
import type { RunOrder } from "@/platform/hosted/paid-scope";
import { usesHosted } from "@/platform/hosted/state";

export type Bought = { item: PriceItem; quantity: number };

type DraftKind = (typeof CHARGED_AS)["rascunhoIaNossa"][number];

const PURPOSE: Record<DraftKind, string> = {
  "ai-prompts": "ai-questions",
  "description-draft": "description",
  "keyword-clusters": "keyword-groups",
  "keyword-ideas": "keyword-ideas",
  "post-draft": "post",
  "post-month": "post",
  rascunho: "review-reply",
  recommendations: "recommendations",
  "review-auto": "review-reply",
  "review-bulk": "review-reply",
  sentiment: "review-themes",
};

export function hostedReference(accountId: string, charge: string): Pick<RunOrder, "charge" | "reference"> {
  return { charge, reference: sha256(`${accountId}:${charge}`) };
}

export function hostedOrder(accountId: string, { item, quantity }: Bought, credits: number, charge: string): RunOrder | null {
  if (isBillingOn() || credits <= 0) return null;
  const purpose = item === "rascunhoIaNossa" ? PURPOSE[kindOf(charge) as DraftKind] : null;
  return { ...hostedReference(accountId, charge), item: PRICE_NAMES[item], purpose, quantity, credits };
}

export function freeLookupOrder(): RunOrder | null {
  if (isBillingOn() || !usesHosted("data")) return null;
  const reference = randomToken();
  return { charge: `conectar:${reference}`, reference, item: PRICE_NAMES.conectar, purpose: null, quantity: 1, credits: 0 };
}
