import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { getLocale, getTranslations } from "next-intl/server";

import { publicOrigin } from "@/features/site/public";
import { htmlLanguage } from "@/platform/i18n/locale";
import { Toaster } from "sonner";
import { answerTexts } from "@/ui/state/answer-texts";
import { Answers } from "@/ui/state/answers";

import "@/ui/styles/tokens.css";

import "@/ui/styles/globals.css";
import "@/ui/styles/answers.css";

const bricolage = localFont({
  src: "../../public/fonts/bricolage-grotesque/800-normal.woff2",
  weight: "200 800",
  variable: "--font-bricolage",
  display: "swap",
  preload: false,
});
const sourceSans = localFont({
  src: "../../public/fonts/source-sans-3/400-normal.woff2",
  weight: "200 900",
  variable: "--font-source-sans",
  display: "swap",
  preload: false,
});
const geistMono = localFont({
  src: "../../public/fonts/geist-mono/400-normal.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
  display: "swap",
});
const geist = localFont({
  src: "../../public/fonts/geist/variable.woff2",
  weight: "100 900",
  variable: "--font-geist",
  display: "swap",
});
const inter = localFont({
  src: [
    { path: "../../public/fonts/inter/400-normal.woff2", weight: "400" },
    { path: "../../public/fonts/inter/500-normal.woff2", weight: "500" },
    { path: "../../public/fonts/inter/600-normal.woff2", weight: "600" },
  ],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  themeColor: "#092742",
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.chrome");
  return {
    metadataBase: new URL(publicOrigin()),
    title: { default: "Open Map SEO", template: "%s · Open Map SEO" },
    openGraph: { siteName: "Open Map SEO", type: "website" },
    twitter: { card: "summary_large_image" },
    description: t("tagline"),
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("acesso.answers")]);
  const lang = htmlLanguage(locale);
  return (
    <html lang={lang} className={`${bricolage.variable} ${sourceSans.variable} ${geistMono.variable} ${inter.variable} ${geist.variable}`}>
      <body>
        <Answers texts={answerTexts(t)}>{children}</Answers>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
