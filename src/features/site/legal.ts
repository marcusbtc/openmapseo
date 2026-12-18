
export const LEGAL_UPDATED_AT = "2026-12-18";

export const REFUND_DAYS = 7;

export function privacyContact(): string | null {
  const v = process.env.PRIVACY_EMAIL?.trim();
  return v && /^[^\s@]+@[^\s@]+$/.test(v) ? v : null;
}

export function sourceCodeUrl(): string | null {
  const v = process.env.SOURCE_CODE_URL?.trim();
  return v && /^https:\/\/\S+$/.test(v) ? v : null;
}

export function publicRepoUrl(): string | null {
  const v = process.env.PUBLIC_REPO_URL?.trim();
  return v && /^https:\/\/[^\s"'<>]+$/.test(v) ? v.replace(/\/+$/, "") : null;
}

export function emailLink(address: string): string {
  return `[${address}](mailto:${address})`;
}
