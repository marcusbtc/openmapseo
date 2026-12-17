import "server-only";

import type { Values } from "@/platform/i18n/error";
import { errorText, serverTranslation } from "@/platform/i18n/server";
import { ConnectionError } from "@/features/connections/types";

export async function networkText(key: string, values?: Values): Promise<string> {
  return (await serverTranslation("servidor.redes"))(key, values);
}

export async function connectionErrorText(error: unknown, fallback: string): Promise<string> {
  return error instanceof ConnectionError ? ((await errorText(error)) ?? fallback) : fallback;
}
