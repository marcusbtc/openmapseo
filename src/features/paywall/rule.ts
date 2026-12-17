export const PAYWALL_PATH = "/activate";
export const PAYWALL_ACCOUNT_PATH = "/activate/account";

export const PURCHASE_MOVEMENT = "recarga";
export const ADMIN_GRANT_MOVEMENT = "ajuste";

export const PAYWALL_OPEN_ACTIONS: readonly string[] = ["get_account", "list_credit_packs", "create_checkout", "get_checkout", "get_credits"];

export const PAYMENT_REQUIRED = {
  status: 402,
  code: "payment_required",
  message: "This account has not bought credits yet. Call list_credit_packs, then create_checkout, show the link or the QR code to a person to pay, then call get_checkout until it is paid. Every other action opens after the first purchase.",
} as const;

export const LOCKED_STEPS: readonly string[] = [
  "This account has not bought credits yet, so only get_account, list_credit_packs, create_checkout, get_checkout and get_credits work.",
  "1. Call list_credit_packs and pick a monthly plan or a pay-as-you-go amount with the person.",
  "2. Call create_checkout with plan_id or amount_usd. Show the person the url or the QR code; they pay on the Stripe page.",
  "3. Call get_checkout with the sessionId and wait_seconds 30 until status is paid. Every action opens at that moment with this same key.",
];

export function accountOpen(input: { billing: boolean; paid: boolean; granted: boolean; admin: boolean }): boolean {
  return !input.billing || input.paid || input.granted || input.admin;
}

export function actionOpenWhileLocked(name: string): boolean {
  return PAYWALL_OPEN_ACTIONS.includes(name);
}
