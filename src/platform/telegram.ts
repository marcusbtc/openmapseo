const TELEGRAM_API = "https://api.telegram.org";
const TIMEOUT_MS = 5000;
const PHOTO_TIMEOUT_MS = 15_000;

export type TelegramChat = { token: string; chatId: string };

function chatFrom(chatId: string | undefined): TelegramChat | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  return token && chatId?.trim() ? { token, chatId: chatId.trim() } : null;
}

export function salesChatFromEnv(): TelegramChat | null {
  return chatFrom(process.env.TELEGRAM_SALES_CHAT_ID);
}

export function bugReportChatFromEnv(): TelegramChat | null {
  return chatFrom(process.env.BUG_REPORTS_TELEGRAM_CHAT_ID) ?? salesChatFromEnv();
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

export async function sendTelegramPhoto(chat: TelegramChat, photo: Buffer, delivery: typeof fetch = fetch): Promise<void> {
  const body = new FormData();
  body.set("chat_id", chat.chatId);
  body.set("photo", new Blob([new Uint8Array(photo)], { type: "image/jpeg" }), "screenshot.jpg");
  const response = await delivery(`${TELEGRAM_API}/bot${chat.token}/sendPhoto`, { method: "POST", body, signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Telegram sendPhoto failed with status ${response.status}`);
}
