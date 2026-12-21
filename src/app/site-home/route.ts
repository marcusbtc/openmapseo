import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { homeDestination } from "@/features/site/home-route";
import { LANGUAGE_HEADER, localizedPath } from "@/features/site/locale-route";
import { siteOrigin, sitePage } from "@/features/site/site-server";
import { sessionUser } from "@/platform/auth/session";
import { isInstalled } from "@/platform/config";
import { isLocale } from "@/platform/i18n/locale";

export const dynamic = "force-dynamic";

export async function GET() {
  const locale = (await headers()).get(LANGUAGE_HEADER);
  const origin = siteOrigin();
  if (!isLocale(locale) || !origin) return new Response(null, { status: 404 });
  const destination = homeDestination({ installed: await isInstalled(), signedIn: Boolean(await sessionUser()) });
  if (destination !== "landing") redirect(destination);
  return sitePage(origin, localizedPath("/", locale));
}
