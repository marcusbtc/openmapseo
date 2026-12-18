import { chosenOffer, PAY_AS_YOU_GO } from "@/features/billing/offer";
import { checkoutTotalCents, feePercent } from "@/features/billing/stripe/fee";
import { usd } from "@/features/billing/usd";
import { chosenPackParam } from "@/features/paywall/chosen-pack";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function chosenPlanText(value: string | undefined, locale: string, t: Translate, percent: number = feePercent()): string | null {
  const choice = chosenOffer(chosenPackParam(value));
  if (!choice) return null;
  if (choice.kind === "payg") return t("signupChosenPayg", { price: usd(checkoutTotalCents(PAY_AS_YOU_GO.minUsd * 100, percent), locale) });
  return t("signupChosenPlan", { credits: choice.plan.credits, price: usd(checkoutTotalCents(choice.plan.usdCents, percent), locale) });
}
