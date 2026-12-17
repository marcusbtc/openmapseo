import { isPairingKey, pairedAccountId } from "@/features/extension/pairing-key";

export type ConfigRow = { key: string; value: string };

export function draftConfigKey(accountId: string) {
  return `ficha.rascunho.${accountId}`;
}

function namesAccount(row: ConfigRow, accountId: string) {
  if (row.key === draftConfigKey(accountId)) return true;
  return isPairingKey(row.key) && pairedAccountId(row.value) === accountId;
}

export function configKeysToDelete(accountId: string, rows: readonly ConfigRow[]): string[] {
  return rows.filter((row) => namesAccount(row, accountId)).map((row) => row.key);
}
