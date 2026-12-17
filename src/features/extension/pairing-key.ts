export const PAIRING_KEY_PREFIX = "extension.";
const BUG_REPORT_KEY_PREFIX = "extension.bug-report.";

export function pairingKey(jti: string) {
  return `${PAIRING_KEY_PREFIX}${jti}`;
}

export function isPairingKey(key: string) {
  return key.startsWith(PAIRING_KEY_PREFIX) && !key.startsWith(BUG_REPORT_KEY_PREFIX);
}

export function pairedAccountId(value: string): string | null {
  try {
    const entry: unknown = JSON.parse(value);
    if (entry && typeof entry === "object" && "accountId" in entry && typeof entry.accountId === "string") return entry.accountId;
    return null;
  } catch {
    return null;
  }
}
