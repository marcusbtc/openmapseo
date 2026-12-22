import { isBillingOn } from "@/features/billing/mode";

export function extensionOpen(input: { admin: boolean; paid: boolean }): boolean {
  return input.admin || input.paid || !isBillingOn();
}
