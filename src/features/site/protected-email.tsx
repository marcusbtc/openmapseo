import { escapeHtml } from "@/features/access/signup";

export function protectedEmailHtml(address: string): string {
  const safe = escapeHtml(address);
  return `<!--email_off--><a href="mailto:${safe}">${safe}</a><!--/email_off-->`;
}

export function ProtectedEmail({ address }: { address: string }) {
  return <span data-email="" dangerouslySetInnerHTML={{ __html: protectedEmailHtml(address) }} />;
}
