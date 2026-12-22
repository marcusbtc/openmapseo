import Link from "next/link";

import { sitePath } from "@/platform/public-site/links";

export function LegalLinks({ texts }: { texts: { terms: string; privacy: string } }) {
  const terms = sitePath("/terms");
  const privacy = sitePath("/privacy");
  if (!terms || !privacy) return null;
  return (
    <footer className="pw-legal oml-s">
      <Link prefetch={false} href={terms}>{texts.terms}</Link>
      <Link prefetch={false} href={privacy}>{texts.privacy}</Link>
    </footer>
  );
}
