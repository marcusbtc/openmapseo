import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/features/access/actions";
import { Logo } from "@/ui/app/logo";

import { LanguageSwitch } from "@/ui/app/language-switch";

export type FrameTexts = { language: string; signOut: string; terms: string; privacy: string };

export function PaywallFrame({ texts, children }: { texts: FrameTexts; children: ReactNode }) {
  return (
    <div className="oml-page ob-screen pw-screen">
      <header className="ob-top">
        <Logo size={28} color="var(--color-navy)" />
        <div className="pw-top-actions">
          <LanguageSwitch label={texts.language} />
          <form action={signOut}>
            <button type="submit" className="oml-btn3">
              {texts.signOut}
            </button>
          </form>
        </div>
      </header>
      <main className="ob-body pw-body">{children}</main>
      <footer className="pw-legal oml-s">
        <Link prefetch={false} href="/terms">{texts.terms}</Link>
        <Link prefetch={false} href="/privacy">{texts.privacy}</Link>
      </footer>
    </div>
  );
}
