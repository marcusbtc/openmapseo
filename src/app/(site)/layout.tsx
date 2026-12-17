import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { JsonLd } from "@/demo/components/json-ld";
import { PinBrand } from "@/demo/components/brand";
import { SiteMenu } from "@/demo/components/site-menu";
import { Rodape } from "@/demo/components/footer";
import { publicOrigin } from "@/features/site/public";
import { signedInUser } from "@/platform/auth/session";

import "@/features/site/site.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.chrome");
  return {
    metadataBase: new URL(publicOrigin()),
    title: { default: "Open Map SEO", template: "%s · Open Map SEO" },
    description: t("tagline"),
    robots: { index: true, follow: true },
  };
}

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  const site = await getTranslations("site");
  const signedIn = Boolean(await signedInUser());
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div className="showcase">
        <JsonLd />
        <a className="skip-link" href="#content">
          {site("chrome.skipToContent")}
        </a>
        <div className="shell">
          <header className="top">
            <Link className="brand" href="/">
              <PinBrand id="topo" />
              Open Map SEO
            </Link>
            <SiteMenu signIn={site("links.signIn")} begin={site("chrome.getStarted")} signedIn={signedIn} />
          </header>
          {children}
          <Rodape />
        </div>
      </div>
    </NextIntlClientProvider>
  );
}
