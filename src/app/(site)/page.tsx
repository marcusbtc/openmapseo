import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";

import { Landing } from "@/features/site/landing";
import { isInstalled } from "@/platform/config";
import { sessionUser } from "@/platform/auth/session";
import { homeDestination } from "@/features/site/home-route";
import { localizedCanonical, languagesOf, organization, pageOpenGraph } from "@/features/site/public";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.landing");
  const url = localizedCanonical("/", await getLocale());
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/", await getLocale(), { title: t("title"), description: t("lede") }),
  };
}

export default async function LandingPage() {
  const destination = homeDestination({ installed: await isInstalled(), signedIn: Boolean(await sessionUser()) });
  if (destination !== "landing") redirect(destination);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization()) }} />
      <Landing />
    </>
  );
}
