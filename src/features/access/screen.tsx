import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { LanguageSelect } from "@/ui/app/language-switch";
import { Logo } from "@/ui/app/logo";

import { DotField } from "./dot-field";

export async function AccessScreen({
  titulo,
  sub,
  sobrelinha,
  rodape,
  legal,
  children,
}: {
  titulo: string;
  sub?: ReactNode;
  sobrelinha?: string;
  rodape?: ReactNode;
  legal?: ReactNode;
  children: ReactNode;
}) {
  const [nav, locale] = await Promise.all([getTranslations("nav"), getLocale()]);
  return (
    <div className="ac-page">
      <DotField />
      <div className="ac-side" data-side="start" aria-hidden="true" />
      <div className="ac-side" data-side="end" aria-hidden="true" />
      <header className="ac-top">
        <Link prefetch={false} href="/" className="ac-brand">
          <Logo size={40} color="var(--color-navy)" />
        </Link>
      </header>
      <main className="ac-panel">
        <div className="ac-inner">
          <div className="ac-head">
            {sobrelinha ? <p className="ac-overline">{sobrelinha}</p> : null}
            <h1 className="ac-title">{titulo}</h1>
            {sub ? <p className="ac-sub">{sub}</p> : null}
          </div>
          {children}
          {rodape ? <div className="ac-footer">{rodape}</div> : null}
        </div>
      </main>
      <footer className="ac-base">
        {legal ? <div className="ac-legal">{legal}</div> : null}
        <LanguageSelect label={nav("language")} className="ac-language" current={locale} />
      </footer>
    </div>
  );
}
