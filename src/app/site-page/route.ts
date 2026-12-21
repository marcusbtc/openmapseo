import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { homeDestination } from "@/features/site/home-route";
import { SITE_HEADER } from "@/features/site/site-rewrite";
import { isSiteHome, siteOrigin, sitePage, siteTarget } from "@/features/site/site-server";
import { sessionUser } from "@/platform/auth/session";
import { isInstalled } from "@/platform/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const target = siteTarget((await headers()).get(SITE_HEADER));
  const origin = siteOrigin();
  if (!target || !origin) return new Response(null, { status: 404 });
  if (isSiteHome(target)) {
    const destination = homeDestination({ installed: await isInstalled(), signedIn: Boolean(await sessionUser()) });
    if (destination !== "landing") redirect(destination);
  }
  return sitePage(origin, target);
}
