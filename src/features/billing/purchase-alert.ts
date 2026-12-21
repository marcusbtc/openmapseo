import type { CreditedPurchase } from "@/features/billing/stripe/credit";
import { usd } from "@/features/billing/usd";
import { salesChatFromEnv, sendTelegramMessage, type TelegramChat } from "@/platform/telegram";

const ALERT_LOCALE = "en-US";

export function purchaseAlertText(purchase: Pick<CreditedPurchase, "cents" | "credits" | "packId">): string {
  const credits = purchase.credits.toLocaleString(ALERT_LOCALE);
  return [`💰 New purchase: ${usd(purchase.cents, ALERT_LOCALE)}`, `${credits} credits · ${purchase.packId}`].join("\n");
}

export async function sendPurchaseAlert(
  purchase: CreditedPurchase,
  chat: TelegramChat | null = salesChatFromEnv(),
  delivery: typeof fetch = fetch,
): Promise<void> {
  if (!chat) return;
  try {
    await sendTelegramMessage(chat, purchaseAlertText(purchase), delivery);
  } catch (error) {
    console.error("[billing] could not send the purchase alert", error instanceof Error ? error.message : error);
  }
}
