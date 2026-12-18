import type { ReactNode } from "react";

import { escapeHtml } from "@/features/access/signup";

export function protectedEmailHtml(address: string): string {
  const safe = escapeHtml(address);
  return `<!--email_off--><a href="mailto:${safe}">${safe}</a><!--/email_off-->`;
}

export function ProtectedEmail({ address }: { address: string }) {
  return <span data-email="" dangerouslySetInnerHTML={{ __html: protectedEmailHtml(address) }} />;
}

export function ProtectedEmailText({ address, className }: { address: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: `<!--email_off-->${escapeHtml(address)}<!--/email_off-->` }} />;
}

export function protectedAddress(chunks: ReactNode) {
  const address = (Array.isArray(chunks) ? chunks : [chunks]).map((part) => (typeof part === "string" || typeof part === "number" ? String(part) : "")).join("");
  return <ProtectedEmailText address={address} />;
}
