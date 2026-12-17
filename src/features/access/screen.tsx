import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { LanguageSelect } from "@/ui/app/language-switch";
import { Logo } from "@/ui/app/logo";

export async function AccessScreen({
  titulo,
  sub,
  sobrelinha,
  rodape,
  children,
}: {
  titulo: string;
  sub?: ReactNode;
  sobrelinha?: string;
  rodape?: ReactNode;
  children: ReactNode;
}) {
  const [nav, locale] = await Promise.all([getTranslations("nav"), getLocale()]);
  return (
    <div className="ac-page">
      <header className="ac-top">
        <Link href="/" className="ac-brand">
          <Logo size={28} color="var(--color-navy)" />
        </Link>
        <LanguageSelect label={nav("language")} className="ac-language" current={locale} />
      </header>
      <main className="ac-inner">
        <div className="ac-head">
          {sobrelinha ? <p className="ac-overline">{sobrelinha}</p> : null}
          <h1 className="ac-title">{titulo}</h1>
          {sub ? <p className="ac-sub">{sub}</p> : null}
        </div>
        {children}
        {rodape ? <div className="ac-footer">{rodape}</div> : null}
      </main>
    </div>
  );
}
