import "server-only";

import { serverTranslation } from "@/platform/i18n/server";

import { MAX_ACTIVE_KEYS, type CreatedKey } from "./keys";

export async function accessText(key: string, values?: Record<string, string | number>): Promise<string> {
  return (await serverTranslation("servidor.acesso"))(key, values);
}

export function keyErrorText(code: Extract<CreatedKey, { ok: false }>["code"]): Promise<string> {
  if (code === "name") return accessText("nomeChave");
  if (code === "scopes") return accessText("escolhaEscopo");
  return accessText("maxChaves", { max: MAX_ACTIVE_KEYS });
}
