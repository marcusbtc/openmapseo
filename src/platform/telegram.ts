const TELEGRAM_API = "https://api.telegram.org";
const TIMEOUT_MS = 5000;

export type TelegramChat = { token: string; chatId: string };

export function salesChatFromEnv(): TelegramChat | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_SALES_CHAT_ID?.trim();
  return token && chatId ? { token, chatId } : null;
}

export async function sendTelegramMessage(chat: TelegramChat, text: string, delivery: typeof fetch = fetch): Promise<void> {
  const response = await delivery(`${TELEGRAM_API}/bot${chat.token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat.chatId, text, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Telegram sendMessage failed with status ${response.status}`);
}
