import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "@/features/site/local-link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { JsonLd } from "@/demo/components/json-ld";
import { PinBrand } from "@/demo/components/brand";
import { SiteMenu } from "@/demo/components/site-menu";
import { Rodape } from "@/demo/components/footer";
import { publicRepoUrl } from "@/features/site/legal";
import { publicOrigin } from "@/features/site/public";
import { ScrollMotion } from "@/features/site/scroll-motion";
import { signedInUser } from "@/platform/auth/session";

import "@/features/site/site.css";

const rethink = localFont({
  src: "../../../public/fonts/rethink-sans/variable.woff2",
  weight: "300 800",
  variable: "--font-rethink",
  display: "swap",
});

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
  const repo = publicRepoUrl();
  const announce = await getTranslations("site.announce");
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div className={`showcase ${rethink.variable}`}>
        <JsonLd />
        <ScrollMotion />
        <a className="skip-link" href="#content">
          {site("chrome.skipToContent")}
        </a>
        <div className="shell">
          {repo ? (
            <a className="announce" href={repo}>
              <span>
                {announce("open")} · {announce("openLink")}
              </span>
            </a>
          ) : (
            <p className="announce">{announce("soon")}</p>
          )}
          <div className="top-wrap">
            <header className="top">
              <Link className="brand" href="/">
                <PinBrand id="topo" tamanho={26} />
                Open Map SEO
              </Link>
              <SiteMenu signIn={site("links.signIn")} begin={site("chrome.getStarted")} signedIn={signedIn} />
            </header>
          </div>
          {children}
          <Rodape />
        </div>
      </div>
    </NextIntlClientProvider>
  );
}
