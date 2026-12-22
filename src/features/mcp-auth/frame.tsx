import Link from "next/link";
import type { ReactNode } from "react";

import { LanguageSwitch } from "@/ui/app/language-switch";
import { Logo } from "@/ui/app/logo";

export type OAuthFrameTexts = { language: string; terms: string; privacy: string };

export function OAuthFrame({ texts, children }: { texts: OAuthFrameTexts; children: ReactNode }) {
  return (
    <div className="oml-page ob-screen pw-screen">
      <header className="ob-top">
        <Logo size={28} color="var(--color-navy)" />
        <LanguageSwitch label={texts.language} />
      </header>
      <main className="ob-body ma-body">{children}</main>
      <footer className="pw-legal oml-s">
        <Link prefetch={false} href="/terms">{texts.terms}</Link>
        <Link prefetch={false} href="/privacy">{texts.privacy}</Link>
      </footer>
    </div>
  );
}

export function OAuthMessage({ title, lede, children }: { title: string; lede: string; children?: ReactNode }) {
  return (
    <section className="oml-card ma-card" aria-labelledby="ma-title">
      <div className="oml-col ma-head">
        <h1 className="oml-h1 ma-title" id="ma-title">
          {title}
        </h1>
        <p className="oml-p">{lede}</p>
      </div>
      {children}
    </section>
  );
}
